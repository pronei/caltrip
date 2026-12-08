package main

import (
	"bytes"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/pronei/caltrip/services/live/internal/feed"
)

func TestPerKeyPerHour(t *testing.T) {
	for _, c := range []struct {
		env  string
		want int
		ok   bool
	}{
		{"", 60, true},
		{"30", 30, true},
		{"0", 0, false},
		{"-5", 0, false},
	} {
		t.Setenv("PER_KEY_PER_HOUR", c.env)
		got, err := perKeyPerHour()
		if (err == nil) != c.ok || got != c.want {
			t.Errorf("PER_KEY_PER_HOUR=%q: got %d, err %v; want %d, ok %v", c.env, got, err, c.want, c.ok)
		}
	}
}

func TestLoadNetworkBesideTheSchedule(t *testing.T) {
	t.Setenv("NETWORK_PATH", "")
	t.Setenv("TIMETABLES_PATH", "")
	n, tt := loadNetwork(slog.Default(), "../../../../packages/data/generated/caltrain.json")
	if n == nil || tt == nil {
		t.Fatal("network not loaded from beside the schedule")
	}
	if n, _ := loadNetwork(slog.Default(), t.TempDir()+"/caltrain.json"); n != nil {
		t.Error("loaded a network that isn't there")
	}
}

func TestQuotaFor(t *testing.T) {
	t.Setenv("QUOTA_PER_HOUR", "")
	if got := quotaFor(5, 60); got != 270 {
		t.Errorf("five keys: %d, want 270", got)
	}
	t.Setenv("QUOTA_PER_HOUR", "100")
	if got := quotaFor(5, 60); got != 100 {
		t.Errorf("QUOTA_PER_HOUR=100: %d", got)
	}
	t.Setenv("QUOTA_PER_HOUR", "500")
	if got := quotaFor(5, 60); got != 270 {
		t.Errorf("QUOTA_PER_HOUR=500 can't raise it past 0.9 of the keys: %d", got)
	}
}

func TestSystemPositions(t *testing.T) {
	t.Setenv("SYSTEM_POSITIONS", "bart=none, vta=sideways")
	got := systemPositions(slog.New(slog.NewTextHandler(io.Discard, nil)))
	// Ferries are reported by default since the daytime recording (WP21): up to 6 with positions in one poll.
	if got["bart"] != "none" || got["vta"] != "reported" || got["muni"] != "reported" || got["ferry"] != "reported" {
		t.Errorf("positions %v", got)
	}
}

func TestBARTCanBeSwitchedOff(t *testing.T) {
	if s, ok := bartSource(); !ok || s.URL != defaultBARTFeed {
		t.Errorf("unset: %v %v", s, ok)
	}
	t.Setenv("BART_FEED_URL", "")
	if _, ok := bartSource(); ok {
		t.Error("BART_FEED_URL empty still gives a source")
	}
	every := liveIntervals(false)
	if every[feed.BARTTripUpdates] != 0 {
		t.Errorf("BART off but polled every %s", every[feed.BARTTripUpdates])
	}
	if liveIntervals(true)[feed.BARTTripUpdates] == 0 {
		t.Error("BART on but not polled")
	}
}

func TestTrafficOffWithoutAKey(t *testing.T) {
	t.Setenv("TOMTOM_API_KEY", "")
	var buf bytes.Buffer
	log := slog.New(slog.NewTextHandler(&buf, nil))
	tr := newTraffic(log, false)
	if tr == nil || tr.Health().Enabled {
		t.Fatal("traffic on without a key")
	}
	if _, _, ok := tr.File(); ok {
		t.Error("a file without a key, outside replay")
	}
	if n := strings.Count(buf.String(), "traffic off: no key"); n != 1 {
		t.Errorf("logged %q %d times:\n%s", "traffic off: no key", n, buf.String())
	}
}

func TestTrafficSampleInReplay(t *testing.T) {
	t.Setenv("TOMTOM_API_KEY", "")
	t.Setenv("TRAFFIC_SAMPLE", "../../testdata/traffic/illustrative.json")
	tr := newTraffic(slog.New(slog.NewTextHandler(io.Discard, nil)), true)
	body, _, ok := tr.File()
	if !ok || !strings.Contains(string(body), `"source":"replay"`) {
		t.Errorf("replay without a key: ok %v", ok)
	}
}

func TestTrafficOnWithAKey(t *testing.T) {
	t.Setenv("TOMTOM_API_KEY", "TOPsecret-KEY-123")
	t.Setenv("TRAFFIC_EVERY", "5m")
	t.Setenv("TRAFFIC_TILES_PER_DAY", "9000")
	var buf bytes.Buffer
	tr := newTraffic(slog.New(slog.NewTextHandler(&buf, nil)), true)
	h := tr.Health()
	if !h.Enabled || h.Cap != 9000 {
		t.Errorf("health %+v", h)
	}
	if strings.Contains(buf.String(), "TOPsecret") {
		t.Errorf("the key was logged:\n%s", buf.String())
	}
}

func TestTrafficWarnsWhenTheIntervalOutspendsTheCap(t *testing.T) {
	t.Setenv("TOMTOM_API_KEY", "k")
	t.Setenv("TRAFFIC_TILES_PER_DAY", "")
	for every, warn := range map[string]bool{"2m": true, "3m": false} {
		t.Setenv("TRAFFIC_EVERY", every)
		var buf bytes.Buffer
		newTraffic(slog.New(slog.NewTextHandler(&buf, nil)), false)
		if got := strings.Contains(buf.String(), "level=WARN"); got != warn {
			t.Errorf("TRAFFIC_EVERY=%s: warned %v, want %v:\n%s", every, got, warn, buf.String())
		}
	}
}

func TestHistoryInMemoryWithoutTheSecrets(t *testing.T) {
	for _, k := range historyEnv {
		t.Setenv(k, "")
	}
	var logs bytes.Buffer
	h := newHistory(slog.New(slog.NewTextHandler(&logs, nil)), time.UTC, false, nil).Health()
	if h.Kept || !strings.Contains(h.Note, "memory only") {
		t.Errorf("health = %+v, want history not kept, and why", h)
	}
}

func TestHistoryWithSomeSecretsNamesTheMissingOnes(t *testing.T) {
	t.Setenv("R2_ACCOUNT_ID", "acct-test")
	t.Setenv("R2_HISTORY_BUCKET", "bucket-test")
	t.Setenv("R2_HISTORY_ACCESS_KEY_ID", "")
	t.Setenv("R2_HISTORY_SECRET_ACCESS_KEY", "")
	var logs bytes.Buffer
	h := newHistory(slog.New(slog.NewTextHandler(&logs, nil)), time.UTC, false, nil).Health()
	if h.Kept || !strings.Contains(h.Note, "R2_HISTORY_ACCESS_KEY_ID, R2_HISTORY_SECRET_ACCESS_KEY not set") {
		t.Errorf("health = %+v", h)
	}
	if strings.Contains(logs.String(), "acct-test") || strings.Contains(h.Note, "acct-test") {
		t.Errorf("a value was logged: %s", logs.String())
	}
}

func TestHistoryInR2WithTheSecrets(t *testing.T) {
	t.Setenv("R2_ACCOUNT_ID", "acct-test")
	t.Setenv("R2_HISTORY_BUCKET", "bucket-test")
	t.Setenv("R2_HISTORY_ACCESS_KEY_ID", "key-id-test")
	t.Setenv("R2_HISTORY_SECRET_ACCESS_KEY", "secret-test")
	var logs bytes.Buffer
	if h := newHistory(slog.New(slog.NewTextHandler(&logs, nil)), time.UTC, false, nil).Health(); !h.Kept {
		t.Errorf("health = %+v, want kept", h)
	}
	if h := newHistory(slog.New(slog.NewTextHandler(&logs, nil)), time.UTC, true, nil).Health(); h.Kept {
		t.Errorf("a replay's history is written: %+v", h)
	}
	for _, v := range []string{"acct-test", "bucket-test", "key-id-test", "secret-test"} {
		if strings.Contains(logs.String(), v) {
			t.Errorf("logs hold %q", v)
		}
	}
}
