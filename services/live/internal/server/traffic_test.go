package server

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/pronei/caltrip/services/live/internal/schedule"
	"github.com/pronei/caltrip/services/live/internal/sse"
	"github.com/pronei/caltrip/services/live/internal/traffic"
)

func trafficServer(t *testing.T, tr *traffic.Service) *httptest.Server {
	t.Helper()
	s, err := schedule.Load("../../../../packages/data/generated/caltrain.json")
	if err != nil {
		t.Fatal(err)
	}
	b := sse.NewBroker(4)
	p := NewPoller(Options{Schedule: s, Source: nil, Broker: b, Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	srv := httptest.NewServer(Handler(p, b, s, []string{"http://localhost:4321"}, tr))
	t.Cleanup(srv.Close)
	return srv
}

func sample(t *testing.T) []byte {
	t.Helper()
	b, err := os.ReadFile("../../testdata/traffic/illustrative.json")
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func get(t *testing.T, url string, h map[string]string) (*http.Response, []byte) {
	t.Helper()
	req, _ := http.NewRequest(http.MethodGet, url, nil)
	for k, v := range h {
		req.Header.Set(k, v)
	}
	// A bare transport: no transparent gzip, so the test sees what was sent.
	resp, err := (&http.Transport{DisableCompression: true}).RoundTrip(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp, b
}

func TestTrafficUnavailable(t *testing.T) {
	quiet := slog.New(slog.NewTextHandler(io.Discard, nil))
	// TomTom down: the refresh the request starts fails, and the answer is 503 once it has.
	fetch := func(context.Context, traffic.Tile) ([]byte, error) { return nil, errors.New("down") }
	noFile := traffic.New(traffic.Options{Fetch: fetch, Log: quiet})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go noFile.Run(ctx)
	for name, tr := range map[string]*traffic.Service{
		"no service": nil,
		"no file":    noFile,
		"no key":     traffic.New(traffic.Options{Log: quiet}),
	} {
		resp, body := get(t, trafficServer(t, tr).URL+"/traffic", nil)
		if resp.StatusCode != http.StatusServiceUnavailable || !strings.Contains(string(body), `"traffic unavailable"`) {
			t.Errorf("%s: %d %s", name, resp.StatusCode, body)
		}
	}
}

func TestTrafficFile(t *testing.T) {
	want := sample(t)
	tr := traffic.New(traffic.Options{Sample: want, Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	srv := trafficServer(t, tr)

	resp, body := get(t, srv.URL+"/traffic", map[string]string{"Origin": "http://localhost:4321"})
	if resp.StatusCode != 200 || !bytes.Equal(body, want) {
		t.Fatalf("%d, %d bytes", resp.StatusCode, len(body))
	}
	for k, v := range map[string]string{
		"Content-Type":                "application/geo+json",
		"Cache-Control":               "public, max-age=60",
		"Access-Control-Allow-Origin": "http://localhost:4321",
	} {
		if got := resp.Header.Get(k); got != v {
			t.Errorf("%s: %q, want %q", k, got, v)
		}
	}
	etag := resp.Header.Get("ETag")
	if etag == "" {
		t.Fatal("no ETag")
	}

	resp, body = get(t, srv.URL+"/traffic", map[string]string{"If-None-Match": etag})
	if resp.StatusCode != http.StatusNotModified || len(body) != 0 {
		t.Errorf("matching ETag: %d, %d bytes", resp.StatusCode, len(body))
	}

	resp, body = get(t, srv.URL+"/traffic", map[string]string{"Accept-Encoding": "gzip, br"})
	if resp.Header.Get("Content-Encoding") != "gzip" || !strings.Contains(resp.Header.Get("Vary"), "Accept-Encoding") {
		t.Fatalf("not gzipped: %v", resp.Header)
	}
	zr, err := gzip.NewReader(bytes.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	plain, _ := io.ReadAll(zr)
	if !bytes.Equal(plain, want) {
		t.Error("gzipped body differs")
	}

	resp, _ = get(t, srv.URL+"/traffic", map[string]string{"Origin": "https://evil.example"})
	if resp.Header.Get("Access-Control-Allow-Origin") != "" {
		t.Error("CORS header for an origin outside ALLOWED_ORIGINS")
	}
}

func TestHealthzCarriesTrafficWithoutTheKey(t *testing.T) {
	const key = "TOPsecret-KEY-123"
	f := &traffic.Fetcher{BaseURL: "http://127.0.0.1:1", Key: key}
	tr := traffic.New(traffic.Options{Fetch: f.Fetch, Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go tr.Run(ctx)
	tr.File() // asks after a quiet spell: a refresh starts, and fails to connect
	deadline := time.Now().Add(5 * time.Second)
	for tr.Health().LastError == "" && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	if tr.Health().LastError == "" {
		t.Fatal("the refresh never failed")
	}
	srv := trafficServer(t, tr)
	_, body := get(t, srv.URL+"/healthz", nil)
	var h struct {
		Traffic *traffic.Health `json:"traffic"`
	}
	if err := json.Unmarshal(body, &h); err != nil || h.Traffic == nil {
		t.Fatalf("no traffic in /healthz: %s", body)
	}
	if !h.Traffic.Enabled || h.Traffic.Cap != 13000 {
		t.Errorf("traffic health %+v", h.Traffic)
	}
	if strings.Contains(string(body), key) || strings.Contains(string(body), "key=") {
		t.Errorf("/healthz carries the key: %s", body)
	}
}

func TestTrafficAfterAQuietSpellWaitsForTheRefresh(t *testing.T) {
	// The first request after nobody asked for a while starts the refresh; it waits for it (a few seconds at most)
	// rather than answer 503 and leave the rider on "isn't available" for a minute.
	fetch := func(ctx context.Context, _ traffic.Tile) ([]byte, error) {
		time.Sleep(20 * time.Millisecond)
		return nil, nil
	}
	tr := traffic.New(traffic.Options{Fetch: fetch, Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go tr.Run(ctx)
	srv := trafficServer(t, tr)
	resp, body := get(t, srv.URL+"/traffic", nil)
	if resp.StatusCode != 200 || !strings.Contains(string(body), `"source":"tomtom"`) {
		t.Fatalf("first request after a quiet spell: %d %s", resp.StatusCode, body)
	}
}

func TestTrafficDoesntWaitWhenNothingIsComing(t *testing.T) {
	tr := traffic.New(traffic.Options{Log: slog.New(slog.NewTextHandler(io.Discard, nil))})
	srv := trafficServer(t, tr)
	start := time.Now()
	resp, _ := get(t, srv.URL+"/traffic", nil)
	if resp.StatusCode != 503 || time.Since(start) > time.Second {
		t.Errorf("no key: %d after %s", resp.StatusCode, time.Since(start))
	}
}
