// Command live polls 511 GTFS-Realtime for Caltrain, joins it to the
// published schedule and serves one resumable SSE stream per station or
// trip. It polls through the authorized keys in TRANSIT_511_API_KEYS (or the
// single TRANSIT_511_API_KEY) in round-robin, each within its own 60/hr limit.
// Without any key (or with LIVE_REPLAY=1) it replays the
// recordings in testdata/evening on a looping virtual clock.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime/debug"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/pronei/caltrip/services/live/internal/feed"
	"github.com/pronei/caltrip/services/live/internal/netdata"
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
	log, flushAlerts := setupAlerts(log, env("SENTRY_RELEASE", version()))
	defer flushAlerts()
	defer func() {
		c, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		shutdownOtel(c)
	}()

	// Several authorized keys (TRANSIT_511_API_KEYS, round-robined, each within
	// its own 60/hr) or the single TRANSIT_511_API_KEY. Values stay in env; only
	// the count is ever logged.
	keys := feed.ParseKeys(os.Getenv("TRANSIT_511_API_KEYS"))
	if len(keys) == 0 {
		if k := os.Getenv("TRANSIT_511_API_KEY"); k != "" {
			keys = []string{k}
		}
	}
	replay := len(keys) == 0 || os.Getenv("LIVE_REPLAY") == "1"
	// Production (fly.toml) sets this: recorded polls are illustrative, so a missing key is an error there, not a replay.
	if replay && os.Getenv("REQUIRE_511_KEY") == "1" {
		return errors.New("REQUIRE_511_KEY=1 but no 511 key is set (TRANSIT_511_API_KEYS or TRANSIT_511_API_KEY), or LIVE_REPLAY=1: refusing to serve a replay; set the keys with fly secrets set")
	}

	schedPath, err := schedulePath()
	if err != nil {
		return err
	}
	sched, err := schedule.Load(schedPath)
	if err != nil {
		return err
	}
	log.Info("schedule loaded", "path", schedPath, "feedVersion", sched.FeedVersion, "trains", len(sched.Trains), "stations", len(sched.Stations))
	// The network (every system the map draws). Without it the service runs as before, without the network and
	// connections views.
	network, timetables := loadNetwork(log, schedPath)
	_, _ = network, timetables

	broker := sse.NewBroker(envInt("SSE_RING", sse.DefaultRing))
	opts := server.Options{Schedule: sched, Broker: broker, Log: log, Replay: replay}
	var httpSource *feed.HTTP
	if replay {
		// The evening commute recording is busier; the late-night one is the fallback.
		dir := firstExisting(env("REPLAY_DIR", ""), "testdata/evening", "services/live/testdata/evening", "testdata/recorded", "services/live/testdata/recorded")
		rp, err := feed.LoadReplay(dir, time.Now)
		if err != nil {
			return err
		}
		opts.Source, opts.Now = rp, rp.Now
		broker.Now = rp.Now // heartbeats carry the replay's clock
		// A replay costs no quota: every feed every 15 s unless set.
		opts.Every = intervals(server.Same(15 * time.Second))
		log.Info("replaying recorded feeds; values are labelled illustrative", "dir", dir, "frames", rp.Frames(), "virtualNow", rp.Now())
	} else {
		// Round-robin across the authorized keys, each capped at PER_KEY_PER_HOUR
		// (default 60, 511's per-key limit). The effective budget is N×perKey, and
		// QUOTA_PER_HOUR still caps the total (defaulting to that product), so the
		// intervals never ask for more than the keys together may serve; the
		// per-key limiter is the hard backstop under that.
		perKey, err := perKeyPerHour()
		if err != nil {
			return err
		}
		pool := feed.NewKeyPool(keys, perKey)
		if d := pool.Duplicates(); d > 0 {
			// A repeated key would get two hourly budgets; the pool keeps it once.
			log.Warn("TRANSIT_511_API_KEYS lists a key more than once; duplicates ignored", "duplicates", d, "keys", pool.Len())
		}
		// A key 511 refuses KEY_RETIRE_AFTER times in a row (401, 403 or 429) leaves
		// the rotation until the next restart. It is named by its place in the
		// list, never by its value.
		pool.RetireAfter = envInt("KEY_RETIRE_AFTER", feed.DefaultRetireAfter)
		pool.OnRetire = func(index, status, failures int) {
			log.Error("511 key retired after repeated refusals; it stays out of rotation until restart",
				"keyIndex", index, "httpStatus", status, "failuresInARow", failures, "keysConfigured", pool.Len())
			alertKeyRetired(index, status, failures, pool.Len())
		}
		httpSource = &feed.HTTP{Keys: pool, BaseURL: os.Getenv("TRANSIT_511_BASE_URL")}
		opts.Source = httpSource
		quota := envInt("QUOTA_PER_HOUR", pool.Len()*perKey)
		opts.Every = quotaSafe(log, intervals(server.DefaultIntervals()), quota)
		log.Info("polling 511", "keys", pool.Len(), "perKeyPerHour", perKey, "quotaPerHour", quota,
			"tripupdates", opts.Every[feed.TripUpdates].String(), "vehiclepositions", opts.Every[feed.VehiclePositions].String(),
			"servicealerts", opts.Every[feed.ServiceAlerts].String(), "requestsPerHour", int(math.Round(opts.Every.RequestsPerHour())))
	}
	p := server.NewPoller(opts)
	if httpSource != nil {
		httpSource.RateLimitRemaining = p.SetRateLimitRemaining
	}

	// First poll before listening, so /now has something to say.
	first, cancel := context.WithTimeout(ctx, 30*time.Second)
	p.Poll(first)
	cancel()
	go p.Run(ctx, envDuration("REFRESH_INTERVAL", 15*time.Second))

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
		Handler:           withSentry(server.Handler(p, broker, sched, origins)),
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

// intervals applies POLL_INTERVAL (every feed) and then POLL_TRIP_UPDATES,
// POLL_VEHICLE_POSITIONS and POLL_SERVICE_ALERTS (one feed each) to def.
func intervals(def server.Intervals) server.Intervals {
	if every := envDuration("POLL_INTERVAL", 0); every > 0 {
		def = server.Same(every)
	}
	out := server.Intervals{}
	for k, v := range map[feed.Kind]string{feed.TripUpdates: "POLL_TRIP_UPDATES", feed.VehiclePositions: "POLL_VEHICLE_POSITIONS", feed.ServiceAlerts: "POLL_SERVICE_ALERTS"} {
		out[k] = envDuration(v, def[k])
	}
	return out
}

// quotaSafe stretches the poll intervals when they would exceed the hourly
// request quota (511's default is 60 per key).
func quotaSafe(log *slog.Logger, every server.Intervals, quota int) server.Intervals {
	fitted, widened := every.FitQuota(quota)
	if widened {
		log.Warn("poll intervals would exceed the 511 quota; widening them (raise QUOTA_PER_HOUR once 511 grants more)",
			"requestsPerHour", int(math.Round(every.RequestsPerHour())), "quotaPerHour", quota,
			"tripupdates", fitted[feed.TripUpdates].String(), "vehiclepositions", fitted[feed.VehiclePositions].String(), "servicealerts", fitted[feed.ServiceAlerts].String())
	}
	return fitted
}

// loadNetwork reads NETWORK_PATH and TIMETABLES_PATH, by default network.json
// and network-timetables.json beside the schedule. A missing or bad network
// file is logged and gives nil: the service runs without the two views that
// need it.
func loadNetwork(log *slog.Logger, schedPath string) (*netdata.Network, *netdata.Timetables) {
	dir := filepath.Dir(schedPath)
	path := env("NETWORK_PATH", filepath.Join(dir, "network.json"))
	n, err := netdata.Load(path)
	if err != nil {
		log.Error("no network file; serving without the network and connections views", "path", path, "err", err)
		return nil, nil
	}
	ttPath := env("TIMETABLES_PATH", filepath.Join(dir, "network-timetables.json"))
	tt, err := netdata.LoadTimetables(ttPath)
	if err != nil {
		log.Error("bad timetables file; connections list no timetabled departures", "path", ttPath, "err", err)
		tt, _ = netdata.LoadTimetables("")
	}
	log.Info("network loaded", "path", path, "systems", n.Systems(), "timetables", ttPath)
	return n, tt
}

// schedulePath prefers SCHEDULE_PATH, then packages/data's generated file
// (from the repo root or from services/live).
func schedulePath() (string, error) {
	if p := os.Getenv("SCHEDULE_PATH"); p != "" {
		return p, nil
	}
	if p := firstExisting("packages/data/generated/caltrain.json", "../../packages/data/generated/caltrain.json"); p != "" {
		return p, nil
	}
	return "", errors.New("no schedule: set SCHEDULE_PATH or run from the repo (packages/data/generated/caltrain.json)")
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

// perKeyPerHour reads PER_KEY_PER_HOUR (default 60, 511's per-key limit). Zero or
// less would turn off both the per-key limiter and, through the default quota of
// N×perKey, the quota as well, so one key could be polled past 511's limit: it
// is refused at start-up.
func perKeyPerHour() (int, error) {
	n := envInt("PER_KEY_PER_HOUR", 60)
	if n <= 0 {
		return 0, fmt.Errorf("PER_KEY_PER_HOUR=%d: it must be at least 1 (511 allows 60 requests an hour per key); unset it for the default", n)
	}
	return n, nil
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
