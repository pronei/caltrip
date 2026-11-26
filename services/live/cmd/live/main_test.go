package main

import (
	"io"
	"log/slog"
	"testing"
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
	if got["bart"] != "none" || got["vta"] != "reported" || got["muni"] != "reported" || got["ferry"] != "none" {
		t.Errorf("positions %v", got)
	}
}
