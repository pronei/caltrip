package main

import (
	"log/slog"
	"os"
	"strings"
	"time"

	"github.com/pronei/caltrip/services/live/internal/history"
	"github.com/pronei/caltrip/services/live/internal/reminders"
	"github.com/pronei/caltrip/services/live/internal/schedule"
	"github.com/pronei/caltrip/services/live/internal/webpush"
)

// defaultSubject is who a push service may contact about our messages, unless
// VAPID_SUBJECT says otherwise.
const defaultSubject = "https://caltrip.pages.dev"

// newReminders is the reminders service. It sends with the pair in
// VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (Fly secrets), and keeps the reminders
// in history's bucket. Without the pair push is off. A replay makes its own pair
// for the run and keeps everything in memory. No key is ever logged.
func newReminders(log *slog.Logger, sched *schedule.Schedule, replay bool, now func() time.Time) *reminders.Service {
	o := reminders.Options{
		Operators: map[string]reminders.Operator{"caltrain": reminders.NewCaltrain(sched)},
		Hosts:     reminders.ParseHosts(os.Getenv("PUSH_HOSTS")),
		Now:       now, Replay: replay, Log: log,
	}
	var keys *webpush.Keys
	if replay {
		var err error
		if keys, err = webpush.Generate(); err != nil {
			o.Why = "no key pair could be made for this run"
		}
		o.StoreWhy = "a replay keeps reminders in memory only"
	} else {
		keys, o.Why = vapidKeys()
		o.Store, o.StoreWhy = remindersStore()
	}
	if keys != nil {
		o.Push = &webpush.Sender{Keys: keys, Subject: env("VAPID_SUBJECT", defaultSubject)}
		log.Info("reminders: push on", "kept", o.Store != nil)
	} else {
		log.Warn("reminders: push off", "why", o.Why)
	}
	return reminders.New(o)
}

// vapidKeys reads the pair, or says why it can't be used (never a value).
func vapidKeys() (*webpush.Keys, string) {
	public, private := os.Getenv("VAPID_PUBLIC_KEY"), os.Getenv("VAPID_PRIVATE_KEY")
	switch {
	case public == "" && private == "":
		return nil, "VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY not set"
	case public == "":
		return nil, "VAPID_PUBLIC_KEY not set"
	case private == "":
		return nil, "VAPID_PRIVATE_KEY not set"
	}
	k, err := webpush.ParseKeys(public, private)
	if err != nil {
		return nil, err.Error()
	}
	return k, ""
}

// remindersStore is history's bucket, or nil and why.
func remindersStore() (history.Store, string) {
	r2, missing := r2FromEnv()
	if r2 == nil {
		return nil, "kept in memory only and lost on restart: " + strings.Join(missing, ", ") + " not set"
	}
	return r2, ""
}
