package main

import (
	"bytes"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/pronei/caltrip/services/live/internal/schedule"
	"github.com/pronei/caltrip/services/live/internal/webpush"
)

func TestNewReminders(t *testing.T) {
	sched, err := schedule.Load("../../../../packages/data/generated/caltrain.json")
	if err != nil {
		t.Fatal(err)
	}
	k, err := webpush.Generate()
	if err != nil {
		t.Fatal(err)
	}
	private, err := k.Private()
	if err != nil {
		t.Fatal(err)
	}
	other, _ := webpush.Generate()
	for _, c := range []struct {
		name, public, private string
		r2, replay            bool
		on, kept              bool
		why                   string
	}{
		{name: "no key", why: "VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY not set"},
		{name: "half a pair", public: k.Public(), why: "VAPID_PRIVATE_KEY not set"},
		{name: "not a pair", public: other.Public(), private: private, why: "doesn't match"},
		{name: "a pair", public: k.Public(), private: private, on: true},
		{name: "a pair and the bucket", public: k.Public(), private: private, r2: true, on: true, kept: true},
		{name: "a replay makes its own and is never kept", public: k.Public(), private: private, r2: true, replay: true, on: true},
	} {
		t.Setenv("VAPID_PUBLIC_KEY", c.public)
		t.Setenv("VAPID_PRIVATE_KEY", c.private)
		for _, e := range historyEnv {
			v := ""
			if c.r2 {
				v = "made-up-value"
			}
			t.Setenv(e, v)
		}
		var logs bytes.Buffer
		s := newReminders(slog.New(slog.NewTextHandler(&logs, nil)), sched, c.replay, time.Now)
		h := s.Health()
		if h.On != c.on || h.Kept != c.kept || !strings.Contains(h.Why, c.why) || (h.Why == "") != c.on || (h.Note == "") != c.kept {
			t.Errorf("%s: health = %+v", c.name, h)
		}
		key, on := s.PublicKey()
		if on != c.on || on && (key == k.Public()) == c.replay {
			t.Errorf("%s: key offered %v, the configured one %v", c.name, on, key == k.Public())
		}
		if strings.Contains(logs.String()+h.Why, private) {
			t.Errorf("%s: the private key was said", c.name)
		}
	}
}
