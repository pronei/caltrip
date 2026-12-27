package server

import (
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/pronei/caltrip/services/live/internal/feed"
	"github.com/pronei/caltrip/services/live/internal/merge"
	"github.com/pronei/caltrip/services/live/internal/reminders"
	"github.com/pronei/caltrip/services/live/internal/sse"
	"github.com/pronei/caltrip/services/live/internal/webpush"
)

const page = "http://localhost:4321"

// remindSetup serves the evening replay (Thursday 2026-10-29, 5:49 PM on), polled
// once, with push on, sending to pushTo.
func remindSetup(t *testing.T, on bool, pushTo *httptest.Server) (*Poller, *clock, *reminders.Service, *httptest.Server) {
	t.Helper()
	s := eveningSchedule(t)
	wall := &clock{t: time.Date(2030, 1, 1, 0, 0, 0, 0, time.UTC)}
	rp, err := feed.LoadReplay("../../testdata/evening", wall.now)
	if err != nil {
		t.Fatal(err)
	}
	quiet := slog.New(slog.NewTextHandler(io.Discard, nil))
	o := reminders.Options{Operators: map[string]reminders.Operator{"caltrain": reminders.NewCaltrain(s)}, Now: rp.Now, Log: quiet, Why: "no key", StoreWhy: "a test"}
	if on {
		k, err := webpush.Generate()
		if err != nil {
			t.Fatal(err)
		}
		o.Push = &webpush.Sender{Keys: k, Subject: "https://caltrip.pages.dev"}
		if pushTo != nil {
			o.Push.Client = pushTo.Client()
			o.Hosts = reminders.ParseHosts(strings.TrimPrefix(pushTo.URL, "https://"))
		}
	}
	rs := reminders.New(o)
	b := sse.NewBroker(16)
	p := NewPoller(Options{Schedule: s, Source: rp, Now: rp.Now, Broker: b, Log: quiet, Reminders: rs})
	p.Poll(context.Background())
	srv := httptest.NewServer(Handler(p, b, s, []string{page}, nil))
	t.Cleanup(srv.Close)
	return p, wall, rs, srv
}

func reminderBody(t *testing.T, endpoint, trip, stop string, at time.Time, lead int) string {
	t.Helper()
	k, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	enc := base64.RawURLEncoding
	b, _ := json.Marshal(map[string]any{
		"subscription": map[string]any{"endpoint": endpoint, "expirationTime": nil,
			"keys": map[string]string{"p256dh": enc.EncodeToString(k.PublicKey().Bytes()), "auth": enc.EncodeToString(make([]byte, 16))}},
		"kind": "depart", "operator": "caltrain", "trip": trip, "stop": stop, "scheduledAt": at.Format(time.RFC3339), "leadMinutes": lead,
	})
	return string(b)
}

// call makes a request from the page at ip and returns the answer.
func call(t *testing.T, method, url, body, ip string, change ...func(*http.Request)) (*http.Response, map[string]any) {
	t.Helper()
	r, err := http.NewRequest(method, url, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	r.Header.Set("Origin", page)
	r.Header.Set("Fly-Client-IP", ip)
	r.Header.Set("Content-Type", "application/json")
	for _, c := range change {
		c(r)
	}
	resp, err := http.DefaultClient.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var v map[string]any
	json.NewDecoder(resp.Body).Decode(&v)
	return resp, v
}

const fcm = "https://fcm.googleapis.com/fcm/send/made-up"

func TestReminderRoutes(t *testing.T) {
	_, _, rs, srv := remindSetup(t, true, nil)
	at := time.Date(2026, 10, 29, 18, 20, 0, 0, eveningSchedule(t).Location)
	good := reminderBody(t, fcm, "526", "san-francisco", at, 10)

	resp, v := call(t, "GET", srv.URL+"/push/key", "", "1.1.1.1")
	text, _ := v["key"].(string)
	if key, _ := base64.RawURLEncoding.DecodeString(text); resp.StatusCode != 200 || len(key) != 65 || key[0] != 4 || resp.Header.Get("Cache-Control") != "public, max-age=300" {
		t.Errorf("/push/key = %d %v", resp.StatusCode, resp.Header)
	}

	resp, v = call(t, "POST", srv.URL+"/reminders", good, "1.1.1.1")
	id, _ := v["id"].(string)
	if resp.StatusCode != 201 || len(id) != 22 || len(v) != 4 || v["fireAt"] == nil || v["basis"] == nil || v["expiresAt"] != "2026-10-30T01:35:00Z" {
		t.Fatalf("POST = %d %v", resp.StatusCode, v)
	}
	if resp.Header.Get("Access-Control-Allow-Origin") != page || resp.Header.Get("Cache-Control") != "no-store" {
		t.Errorf("headers = %v", resp.Header)
	}
	resp, v = call(t, "POST", srv.URL+"/reminders", strings.Replace(good, `"leadMinutes":10`, `"leadMinutes":5`, 1), "1.1.1.1")
	if resp.StatusCode != 200 || v["id"] != id {
		t.Errorf("same reminder = %d %v", resp.StatusCode, v)
	}

	for i, c := range []struct {
		name, body string
		status     int
		code       string
		change     func(*http.Request)
	}{
		{"not JSON", "{", 400, "bad-request", nil},
		{"two values", good + good, 400, "bad-request", nil},
		{"wrong type", `{"leadMinutes":"10"}`, 400, "bad-request", nil},
		{"no origin", good, 403, "origin", func(r *http.Request) { r.Header.Del("Origin") }},
		{"another origin", good, 403, "origin", func(r *http.Request) { r.Header.Set("Origin", "https://example.com") }},
		{"too long", good + strings.Repeat(" ", 4096), 413, "too-large", nil},
		{"not said to be JSON", good, 415, "content-type", func(r *http.Request) { r.Header.Set("Content-Type", "text/plain") }},
		{"operator", strings.Replace(good, "caltrain", "bart", 1), 422, "operator", nil},
		{"trip", strings.Replace(good, `"526"`, `"9999"`, 1), 422, "unknown-trip", nil},
		{"time", reminderBody(t, fcm, "526", "san-francisco", at.Add(time.Minute), 10), 422, "mismatch", nil},
		{"lead", reminderBody(t, fcm, "526", "san-francisco", at, 121), 422, "lead", nil},
		{"past", reminderBody(t, fcm, "526", "san-francisco", at, 60), 422, "past", nil},
		{"too far", reminderBody(t, fcm, "526", "san-francisco", at.AddDate(0, 0, 8), 10), 422, "too-far", nil},
		{"host", reminderBody(t, "https://127.0.0.1/x", "526", "san-francisco", at, 10), 422, "endpoint-host", nil},
	} {
		change := c.change
		if change == nil {
			change = func(*http.Request) {}
		}
		resp, v := call(t, "POST", srv.URL+"/reminders", c.body, fmt.Sprintf("2.2.2.%d", i), change)
		if resp.StatusCode != c.status || v["error"] != c.code || len(v) != 1 {
			t.Errorf("%s: %d %v, want %d %s", c.name, resp.StatusCode, v, c.status, c.code)
		}
	}

	// Four for one subscription, and no more.
	set := 1
	for _, tr := range eveningSchedule(t).TrainsByNumber("526") {
		for _, st := range tr.Stops[1 : len(tr.Stops)-1] {
			dep, ok := departure(t, "526", st.StationID, at)
			if !ok || set > 4 {
				continue
			}
			set++
			resp, v := call(t, "POST", srv.URL+"/reminders", reminderBody(t, fcm, "526", st.StationID, dep, 10), "3.3.3.3")
			if set <= 4 && resp.StatusCode != 201 || set > 4 && (resp.StatusCode != 409 || v["error"] != "too-many") {
				t.Errorf("reminder %d: %d %v", set, resp.StatusCode, v)
			}
		}
	}
	if set != 5 {
		t.Fatalf("tried only %d", set)
	}

	var h Health
	hr := getJSON(t, srv.URL+"/healthz", &h)
	if hr.StatusCode != 200 || h.Push == nil || !h.Push.On || h.Push.Pending != 4 || h.Push.Endpoints != 1 || h.Push.Kept {
		t.Errorf("push health = %+v", h.Push)
	}
	raw, _ := json.Marshal(h)
	for _, secret := range []string{"fcm.googleapis", "made-up", text, id} {
		if strings.Contains(string(raw), secret) {
			t.Errorf("/healthz holds %q", secret)
		}
	}

	for range 2 { // there, then absent
		if resp, _ := call(t, "DELETE", srv.URL+"/reminders/"+id, "", "4.4.4.4"); resp.StatusCode != 204 {
			t.Errorf("DELETE = %d", resp.StatusCode)
		}
	}
	if n := rs.Health().Pending; n != 3 {
		t.Errorf("%d pending after the delete", n)
	}
	if resp, _ := call(t, "DELETE", srv.URL+"/reminders/"+id, "", "4.4.4.4", func(r *http.Request) { r.Header.Del("Origin") }); resp.StatusCode != 403 {
		t.Errorf("DELETE with no origin = %d", resp.StatusCode)
	}

	// Ten writes a minute from one address, whatever they are.
	for i := range 11 {
		method, path := "DELETE", "/reminders/x"
		if i%2 == 0 {
			method, path = "POST", "/reminders"
		}
		resp, v := call(t, method, srv.URL+path, "{", "5.5.5.5")
		if limited := resp.StatusCode == 429; limited != (i == 10) {
			t.Errorf("write %d = %d", i+1, resp.StatusCode)
		} else if limited && (resp.Header.Get("Retry-After") == "" || !strings.Contains(resp.Header.Get("Access-Control-Expose-Headers"), "Retry-After") || v["error"] == nil) {
			t.Errorf("429 = %v %v", v, resp.Header)
		}
	}
	if resp, _ := call(t, "DELETE", srv.URL+"/reminders/x", "", "6.6.6.6"); resp.StatusCode != 204 {
		t.Errorf("another address = %d", resp.StatusCode)
	}
}

func departure(t *testing.T, trip, stop string, day time.Time) (time.Time, bool) {
	t.Helper()
	s := eveningSchedule(t)
	for _, tr := range s.TrainsByNumber(trip) {
		if i := tr.StopIndex(stop); i >= 0 && s.RunsOn(tr, s.ServiceDay(day)) {
			_, d := s.StopTimes(tr, i, s.ServiceDay(day))
			return d, true
		}
	}
	return time.Time{}, false
}

// Twelve pending from one address, whatever the subscriptions; a thirteenth is
// told when to come back, and another address isn't held up.
func TestReminderClientLimit(t *testing.T) {
	_, wall, rs, _ := remindSetup(t, true, nil)
	mux := http.NewServeMux()
	reminderRoutes(mux, rs, []string{page}, wall.now)
	srv := httptest.NewServer(mux)
	defer srv.Close()
	at := time.Date(2026, 10, 29, 18, 20, 0, 0, eveningSchedule(t).Location)
	post := func(i int, ip string) (*http.Response, map[string]any) {
		return call(t, "POST", srv.URL+"/reminders", reminderBody(t, fmt.Sprintf("%s-%d", fcm, i), "526", "san-francisco", at, 10), ip)
	}
	for i := range reminders.PerClient {
		if i%writesPerWindow == 0 {
			wall.add(writeWindow)
		}
		if resp, v := post(i, "9.9.9.9"); resp.StatusCode != 201 || v["illustrative"] != nil {
			t.Fatalf("reminder %d: %d %v", i+1, resp.StatusCode, v)
		}
	}
	wall.add(writeWindow) // past the per-minute limit, so the answer is the pending cap's
	resp, v := post(reminders.PerClient+1, "9.9.9.9")
	// The clock has moved a minute for every ten set; the first expires at 6:35.
	if wait, _ := strconv.Atoi(resp.Header.Get("Retry-After")); resp.StatusCode != 429 || v["error"] != "too-many-requests" || wait < 20*60 || wait > 50*60 {
		t.Errorf("one over the cap: %d %v, Retry-After %d", resp.StatusCode, v, wait)
	}
	if resp, v := post(reminders.PerClient+2, "9.9.9.8"); resp.StatusCode != 201 {
		t.Errorf("another address: %d %v", resp.StatusCode, v)
	}
}

func TestReminderPreflight(t *testing.T) {
	_, _, _, srv := remindSetup(t, true, nil)
	resp, _ := call(t, "OPTIONS", srv.URL+"/reminders", "", "1.1.1.1")
	h := resp.Header
	if resp.StatusCode != 204 || h.Get("Access-Control-Allow-Origin") != page || !strings.Contains(h.Get("Access-Control-Allow-Methods"), "POST, DELETE") ||
		!strings.Contains(h.Get("Access-Control-Allow-Headers"), "Content-Type") {
		t.Errorf("preflight = %d %v", resp.StatusCode, h)
	}
}

func TestRemindersOff(t *testing.T) {
	_, _, _, srv := remindSetup(t, false, nil)
	at := time.Date(2026, 10, 29, 18, 20, 0, 0, eveningSchedule(t).Location)
	for _, c := range [][2]string{{"GET", "/push/key"}, {"POST", "/reminders"}} {
		resp, v := call(t, c[0], srv.URL+c[1], reminderBody(t, fcm, "526", "san-francisco", at, 10), "1.1.1.1")
		if resp.StatusCode != 503 || v["error"] != "push-off" {
			t.Errorf("%s %s = %d %v", c[0], c[1], resp.StatusCode, v)
		}
	}
	if resp, _ := call(t, "DELETE", srv.URL+"/reminders/x", "", "1.1.1.1"); resp.StatusCode != 204 {
		t.Errorf("DELETE = %d", resp.StatusCode)
	}
	var h Health
	getJSON(t, srv.URL+"/healthz", &h)
	if h.Push == nil || h.Push.On || h.Push.Why != "no key" {
		t.Errorf("push health = %+v", h.Push)
	}
}

// A reminder set over HTTP during the evening's recording follows the live
// time 511 gave for its train, and reaches the push service.
func TestReminderFollowsTheReplay(t *testing.T) {
	var mu sync.Mutex
	var topics []string
	push := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		topics = append(topics, r.Header.Get("Topic"))
		w.WriteHeader(http.StatusCreated)
	}))
	defer push.Close()
	p, wall, rs, srv := remindSetup(t, true, push)

	// Any train 511 predicts, leaving some stop 15 to 40 minutes from now.
	var stop string
	var d merge.Departure
	p.mu.Lock()
	now := p.lastNow
	for id, v := range p.state.Stations {
		for _, x := range v.Departures {
			if x.ExpectedAt != nil && x.Status == "scheduled" && x.ExpectedAt.After(now.Add(15*time.Minute)) && x.ExpectedAt.Before(now.Add(40*time.Minute)) &&
				x.DelayMinutes != nil && *x.DelayMinutes < 10 {
				stop, d = id, x
			}
		}
	}
	p.mu.Unlock()
	if stop == "" {
		t.Fatal("no predicted departure in the recording")
	}
	lead := int(d.ExpectedAt.Sub(now)/time.Minute) - 2
	resp, v := call(t, "POST", srv.URL+"/reminders", reminderBody(t, push.URL+"/s", d.Train, stop, d.ScheduledAt, lead), "1.1.1.1")
	if resp.StatusCode != 201 || v["basis"] != "live" {
		t.Fatalf("POST = %d %v", resp.StatusCode, v)
	}
	if want := d.ExpectedAt.Add(-time.Duration(lead) * time.Minute).UTC().Format(time.RFC3339); v["fireAt"] != want {
		t.Errorf("fireAt = %v, want %s", v["fireAt"], want)
	}
	for range 10 {
		rs.Tick(context.Background())
		wall.add(61 * time.Second)
		p.Poll(context.Background())
	}
	mu.Lock()
	defer mu.Unlock()
	if len(topics) != 1 || topics[0] != v["id"] {
		t.Errorf("sent %v, want %v once", topics, v["id"])
	}
}

func TestWriteLimitWindowAndAddresses(t *testing.T) {
	c := &clock{t: time.Date(2030, 1, 1, 0, 0, 0, 0, time.UTC)}
	l := &writeLimit{now: c.now, seen: map[string][]time.Time{}}
	for range writesPerWindow {
		if l.take("a") != 0 {
			t.Fatal("limited too soon")
		}
		c.add(time.Second)
	}
	if w := l.take("a"); w != 50*time.Second {
		t.Errorf("wait = %s, want 50s", w)
	}
	c.add(50 * time.Second)
	if l.take("a") != 0 {
		t.Error("still limited once the first write is a minute old")
	}
	c.add(2 * time.Minute)
	l.take("b")
	if len(l.seen) != 1 {
		t.Errorf("%d addresses kept after their minute", len(l.seen))
	}
	for in, want := range map[string]string{"1.2.3.4": "1.2.3.4", "::ffff:1.2.3.4": "1.2.3.4", "2001:db8:1:2:3:4:5:6": "2001:db8:1:2::/64", "nonsense": "unknown"} {
		r := httptest.NewRequest("POST", "/", nil)
		r.Header.Set("Fly-Client-IP", in)
		if got := clientAddr(r); got != want {
			t.Errorf("%s counts as %s, want %s", in, got, want)
		}
	}
}
