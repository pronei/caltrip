package main

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/getsentry/sentry-go"
	sentryhttp "github.com/getsentry/sentry-go/http"
	sentryslog "github.com/getsentry/sentry-go/slog"
)

// setupAlerts turns on Sentry when SENTRY_DSN is set: errors and panics,
// traces of the short requests, and Warn and Error log lines as Sentry logs.
// It returns the logger to use from here on (the same one without a DSN) and
// a flush for shutdown. Without a DSN alerts are log lines only, so local runs
// and the replay need nothing.
func setupAlerts(log *slog.Logger, release string) (*slog.Logger, func()) {
	dsn := os.Getenv("SENTRY_DSN")
	if dsn == "" {
		return log, func() {}
	}
	environment := env("SENTRY_ENVIRONMENT", "development")
	rate := tracesRate(environment)
	err := sentry.Init(sentry.ClientOptions{
		Dsn:           dsn,
		Release:       release,
		Environment:   environment,
		ServerName:    "caltrip-live",
		EnableTracing: true,
		TracesSampler: func(c sentry.SamplingContext) float64 {
			// An SSE stream stays open for as long as a rider watches: one
			// transaction per stream would last hours and say nothing. The
			// health check is Fly's, every few seconds.
			if name := c.Span.Name; strings.HasPrefix(name, "GET /sse/") || name == "GET /healthz" {
				return 0
			}
			return rate
		},
	})
	if err != nil {
		log.Warn("sentry not started", "err", err)
		return log, func() {}
	}
	toSentry := sentryslog.Option{LogLevel: []slog.Level{slog.LevelWarn, slog.LevelError}}.NewSentryHandler(context.Background())
	log = slog.New(fanout{log.Handler(), toSentry})
	slog.SetDefault(log)
	log.Info("alerts go to Sentry", "environment", environment, "tracesSampleRate", rate)
	return log, func() { sentry.Flush(2 * time.Second) }
}

// tracesRate is SENTRY_TRACES_SAMPLE_RATE, else every trace locally and one in
// ten in production.
func tracesRate(environment string) float64 {
	if v, err := strconv.ParseFloat(os.Getenv("SENTRY_TRACES_SAMPLE_RATE"), 64); err == nil && v >= 0 && v <= 1 {
		return v
	}
	if environment == "production" {
		return 0.1
	}
	return 1.0
}

// withSentry reports panics in a handler and traces each request. A no-op
// without SENTRY_DSN. Its response writer keeps http.Flusher, which SSE needs.
func withSentry(h http.Handler) http.Handler {
	if sentry.CurrentHub().Client() == nil {
		return h
	}
	return sentryhttp.New(sentryhttp.Options{Repanic: true}).Handle(h)
}

// fanout writes each record to every handler that takes its level. Go 1.26
// has slog.NewMultiHandler; this module is on 1.25.
type fanout []slog.Handler

func (f fanout) Enabled(ctx context.Context, l slog.Level) bool {
	for _, h := range f {
		if h.Enabled(ctx, l) {
			return true
		}
	}
	return false
}

func (f fanout) Handle(ctx context.Context, r slog.Record) error {
	var first error
	for _, h := range f {
		if h.Enabled(ctx, r.Level) {
			if err := h.Handle(ctx, r.Clone()); err != nil && first == nil {
				first = err
			}
		}
	}
	return first
}

func (f fanout) WithAttrs(as []slog.Attr) slog.Handler {
	out := make(fanout, len(f))
	for i, h := range f {
		out[i] = h.WithAttrs(as)
	}
	return out
}

func (f fanout) WithGroup(name string) slog.Handler {
	out := make(fanout, len(f))
	for i, h := range f {
		out[i] = h.WithGroup(name)
	}
	return out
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
