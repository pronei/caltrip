// Command live polls 511 GTFS-Realtime for Caltrain, joins it to the
// published schedule and serves one resumable SSE stream per station or
// trip. Without TRANSIT_511_API_KEY (or with LIVE_REPLAY=1) it replays the
// recordings in testdata/recorded on a looping virtual clock.
package main

import (
	"context"
	"errors"
	"log/slog"
	"math"
	"net"
	"net/http"
	"os"
	"os/signal"
	"runtime/debug"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/pronei/caltrip/services/live/internal/feed"
	"github.com/pronei/caltrip/services/live/internal/otel"
	"github.com/pronei/caltrip/services/live/internal/schedule"
	"github.com/pronei/caltrip/services/live/internal/server"
	"github.com/pronei/caltrip/services/live/internal/sse"
)

func main() {
	log := newLogger()
	slog.SetDefault(log)
	if err := run(log); err != nil {
		log.Error("exit", "err", err)
		os.Exit(1)
	}
}

func run(log *slog.Logger) error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	shutdownOtel, err := otel.Setup(ctx, "caltrip-live", version())
	if err != nil {
		return err
	}
	defer func() {
		c, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		shutdownOtel(c)
	}()

	key := os.Getenv("TRANSIT_511_API_KEY")
	replay := key == "" || os.Getenv("LIVE_REPLAY") == "1"

	schedPath, err := schedulePath(replay)
	if err != nil {
		return err
	}
	sched, err := schedule.Load(schedPath)
	if err != nil {
		return err
	}
	log.Info("schedule loaded", "path", schedPath, "feedVersion", sched.FeedVersion, "trains", len(sched.Trains), "stations", len(sched.Stations))

	broker := sse.NewBroker(envInt("SSE_RING", sse.DefaultRing))
	opts := server.Options{Schedule: sched, Broker: broker, Log: log, Replay: replay}
	var interval time.Duration
	var httpSource *feed.HTTP
	if replay {
		dir := firstExisting(env("REPLAY_DIR", ""), "testdata/recorded", "services/live/testdata/recorded")
		rp, err := feed.LoadReplay(dir, time.Now)
		if err != nil {
			return err
		}
		opts.Source, opts.Now = rp, rp.Now
		interval = envDuration("POLL_INTERVAL", 15*time.Second)
		log.Info("replaying recorded feeds; values are labelled illustrative", "dir", dir, "frames", rp.Frames(), "virtualNow", rp.Now())
	} else {
		httpSource = &feed.HTTP{APIKey: key, BaseURL: os.Getenv("TRANSIT_511_BASE_URL")}
		opts.Source = httpSource
		interval = quotaSafe(log, envDuration("POLL_INTERVAL", 60*time.Second), envInt("QUOTA_PER_HOUR", 60))
		log.Info("polling 511", "interval", interval.String())
	}
	p := server.NewPoller(opts)
	if httpSource != nil {
		httpSource.RateLimitRemaining = p.SetRateLimitRemaining
	}

	// First poll before listening, so /now has something to say.
	first, cancel := context.WithTimeout(ctx, 30*time.Second)
	p.Poll(first)
	cancel()
	go p.Run(ctx, interval, envDuration("REFRESH_INTERVAL", 15*time.Second))

	addr := os.Getenv("LIVE_ADDR")
	if addr == "" {
		addr = ":" + env("PORT", "8080")
	}
	var origins []string
	if v := os.Getenv("ALLOWED_ORIGINS"); v != "" {
		origins = strings.Split(v, ",")
	}
	srv := &http.Server{
		Addr:              addr,
		Handler:           server.Handler(p, broker, sched, origins),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
		// No WriteTimeout: SSE responses stay open. Streams end when ctx does.
		BaseContext: func(net.Listener) context.Context { return ctx },
	}
	errc := make(chan error, 1)
	go func() { errc <- srv.ListenAndServe() }()
	log.Info("listening", "addr", addr)

	select {
	case err := <-errc:
		return err
	case <-ctx.Done():
	}
	log.Info("shutting down")
	c, cancelShutdown := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelShutdown()
	if err := srv.Shutdown(c); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

// quotaSafe widens the poll interval when three feeds per poll would exceed
// the hourly request quota (511's default is 60 per key).
func quotaSafe(log *slog.Logger, interval time.Duration, quota int) time.Duration {
	if quota <= 0 {
		return interval
	}
	perHour := float64(len(feed.Kinds)) * float64(time.Hour) / float64(interval)
	if perHour <= float64(quota) {
		return interval
	}
	widened := time.Duration(math.Ceil(float64(len(feed.Kinds))*3600/float64(quota))) * time.Second
	log.Warn("POLL_INTERVAL would exceed the 511 quota; widening it (raise QUOTA_PER_HOUR once 511 grants more)",
		"requested", interval.String(), "requestsPerHour", int(perHour), "quotaPerHour", quota, "using", widened.String())
	return widened
}

// schedulePath prefers SCHEDULE_PATH, then packages/data's generated file
// (from the repo root or from services/live). In replay mode it falls back
// to the stand-in generated into testdata.
func schedulePath(replay bool) (string, error) {
	if p := os.Getenv("SCHEDULE_PATH"); p != "" {
		return p, nil
	}
	if p := firstExisting("packages/data/generated/caltrain.json", "../../packages/data/generated/caltrain.json"); p != "" {
		return p, nil
	}
	if p := firstExisting("testdata/schedule/caltrain.json", "services/live/testdata/schedule/caltrain.json"); p != "" {
		slog.Warn("packages/data/generated/caltrain.json not found; using the testdata schedule", "path", p, "replay", replay)
		return p, nil
	}
	return "", errors.New("no schedule: set SCHEDULE_PATH or generate packages/data/generated/caltrain.json")
}

func firstExisting(paths ...string) string {
	for _, p := range paths {
		if p == "" {
			continue
		}
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return ""
}

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func envInt(k string, def int) int {
	if n, err := strconv.Atoi(os.Getenv(k)); err == nil {
		return n
	}
	return def
}

func envDuration(k string, def time.Duration) time.Duration {
	v := os.Getenv(k)
	if v == "" {
		return def
	}
	if d, err := time.ParseDuration(v); err == nil && d > 0 {
		return d
	}
	if n, err := strconv.Atoi(v); err == nil && n > 0 {
		return time.Duration(n) * time.Second
	}
	slog.Warn("ignoring bad duration", "var", k, "value", v)
	return def
}

func newLogger() *slog.Logger {
	if os.Getenv("LOG_FORMAT") == "json" {
		return slog.New(slog.NewJSONHandler(os.Stderr, nil))
	}
	return slog.New(slog.NewTextHandler(os.Stderr, nil))
}

func version() string {
	if bi, ok := debug.ReadBuildInfo(); ok {
		for _, s := range bi.Settings {
			if s.Key == "vcs.revision" && len(s.Value) >= 7 {
				return s.Value[:7]
			}
		}
	}
	return "dev"
}
