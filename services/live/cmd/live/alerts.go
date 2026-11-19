package main

import (
	"fmt"
	"log/slog"
	"os"
	"time"

	"github.com/getsentry/sentry-go"
)

// setupAlerts turns on Sentry when SENTRY_DSN is set and returns a flush for
// shutdown. Without a DSN alerts are log lines only, so local runs and the
// replay need nothing.
func setupAlerts(log *slog.Logger, release string) func() {
	dsn := os.Getenv("SENTRY_DSN")
	if dsn == "" {
		return func() {}
	}
	if err := sentry.Init(sentry.ClientOptions{Dsn: dsn, Release: release, ServerName: "caltrip-live"}); err != nil {
		log.Warn("sentry not started", "err", err)
		return func() {}
	}
	log.Info("alerts go to Sentry")
	return func() { sentry.Flush(2 * time.Second) }
}

// alertKeyRetired raises one Sentry event when a 511 key is taken out of
// rotation. It carries the key's place in the list, never its value. A no-op
// without SENTRY_DSN.
func alertKeyRetired(index, status, failures, configured int) {
	if sentry.CurrentHub().Client() == nil {
		return
	}
	sentry.WithScope(func(s *sentry.Scope) {
		s.SetLevel(sentry.LevelError)
		s.SetTag("key_index", fmt.Sprint(index))
		s.SetTag("http_status", fmt.Sprint(status))
		s.SetFingerprint([]string{"511-key-retired", fmt.Sprint(index)})
		s.SetContext("511 key", map[string]any{"index": index, "failuresInARow": failures, "httpStatus": status, "keysConfigured": configured})
		sentry.CaptureMessage(fmt.Sprintf("511 key #%d retired after %d refused requests in a row (HTTP %d)", index, failures, status))
	})
}
