// Command live polls 511 GTFS-Realtime for Caltrain, joins it to the
// published schedule and serves one resumable SSE stream per station or
// trip. It polls through the authorized keys in TRANSIT_511_API_KEYS (or the
// single TRANSIT_511_API_KEY) in round-robin, each within its own 60/hr limit.
// It also reads 511's regional feed and BART's own keyless feed for every
// other system the map draws (the network and connections views). Without
// any key (or with LIVE_REPLAY=1) it replays the recordings in testdata/bay
// on a looping virtual clock.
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
	"github.com/pronei/caltrip/services/live/internal/history"
	"github.com/pronei/caltrip/services/live/internal/netdata"
	"github.com/pronei/caltrip/services/live/internal/netview"
	"github.com/pronei/caltrip/services/live/internal/otel"
	"github.com/pronei/caltrip/services/live/internal/reminders"
	"github.com/pronei/caltrip/services/live/internal/schedule"
	"github.com/pronei/caltrip/services/live/internal/server"
	"github.com/pronei/caltrip/services/live/internal/sse"
	"github.com/pronei/caltrip/services/live/internal/traffic"
)

// shutdownTimeout is how long the open requests and the last writes (history,
// reminders) get, together, once the process is told to stop. fly.toml sets no
// kill_timeout, so Fly kills the Machine 5 s after its signal.
const shutdownTimeout = 4 * time.Second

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

	broker := sse.NewBroker(envInt("SSE_RING", sse.DefaultRing))
	opts := server.Options{Schedule: sched, Broker: broker, Log: log, Replay: replay}
	if network != nil {
		opts.Network = netview.NewBuilder(network, timetables)
		opts.Positions = systemPositions(log)
		opts.Notes = systemNotes
	}
	var pool *feed.KeyPool
	var perKey int
	if replay {
		// The Bay recording (every system) first; the evening commute, then the late-night one, are the fallbacks.
		dir := firstExisting(env("REPLAY_DIR", ""), "testdata/bay", "services/live/testdata/bay", "testdata/evening", "services/live/testdata/evening", "testdata/recorded", "services/live/testdata/recorded")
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
		// (default 60, 511's per-key limit). The budget is 0.9 of what the usable
		// keys allow (server.Quota), re-fitted whenever a key retires, rests after
		// a 429 or comes back; QUOTA_PER_HOUR, when set, caps it further. The
		// per-key limiter is the hard backstop under that.
		perKey, err = perKeyPerHour()
		if err != nil {
			return err
		}
		pool = feed.NewKeyPool(keys, perKey)
		if d := pool.Duplicates(); d > 0 {
			// A repeated key would get two hourly budgets; the pool keeps it once.
			log.Warn("TRANSIT_511_API_KEYS lists a key more than once; duplicates ignored", "duplicates", d, "keys", pool.Len())
		}
		// A key 511 refuses KEY_RETIRE_AFTER times in a row (401 or 403) leaves
		// the rotation until the next restart; a 429 rests it for ten minutes. It
		// is named by its place in the list, never by its value.
		pool.RetireAfter = envInt("KEY_RETIRE_AFTER", feed.DefaultRetireAfter)
		pool.OnRetire = func(index, status, failures int) {
			log.Error("511 key retired after repeated refusals; it stays out of rotation until restart",
				"keyIndex", index, "httpStatus", status, "failuresInARow", failures, "keysConfigured", pool.Len())
			alertKeyRetired(index, status, failures, pool.Len())
		}
		http511 := &feed.HTTP{Keys: pool, BaseURL: os.Getenv("TRANSIT_511_BASE_URL")}
		mux := feed.Mux{}
		for _, k := range server.AllKinds {
			if k.Costs511() {
				mux[k] = http511
			}
		}
		// BART's own feed needs no key. BART_FEED_URL set empty switches it off.
		bart, bartOn := bartSource()
		if bartOn {
			mux[feed.BARTTripUpdates] = bart
		}
		opts.Source = mux
		opts.Every = liveIntervals(bartOn)
		opts.Quota = quotaFor(pool.Len(), perKey)
		fitted, _ := opts.Every.FitQuota(opts.Quota)
		log.Info("polling 511", "keys", pool.Len(), "perKeyPerHour", perKey, "quotaPerHour", opts.Quota,
			"requestsPerHour", int(math.Round(fitted.RequestsPerHour())), "intervals", describe(fitted))
	}
	// The history of Caltrain's runs, on the poller's clock (a replay's own).
	hist := newHistory(log, sched.Location, replay, opts.Now)
	opts.History = hist
	// Reminders, sent on the same clock from what the poller merges.
	remind := newReminders(log, sched, replay, opts.Now)
	opts.Reminders = remind
	p := server.NewPoller(opts)
	if pool != nil {
		// #154: fit the intervals to the keys that can be used now.
		pool.OnChange = func(usable int) {
			if usable == 0 {
				return // nothing can be sent; the pool refuses every request until a key comes back
			}
			p.Refit(quotaFor(usable, perKey))
		}
	}

	// First poll before listening, so /now has something to say.
	first, cancel := context.WithTimeout(ctx, 30*time.Second)
	p.Poll(first)
	cancel()
	go p.Run(ctx, envDuration("REFRESH_INTERVAL", 15*time.Second))
	histDone := make(chan struct{})
	go func() {
		defer close(histDone)
		hist.Run(ctx)
	}()
	remindWrite := runReminders(remind)
	defer remindWrite.stop()
	tr := newTraffic(log, replay)
	go tr.Run(ctx)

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
		Handler:           withSentry(server.Handler(p, broker, sched, origins, tr)),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
		// No WriteTimeout: it would end every SSE stream at that age. The stream handler sets a deadline on each
		// write instead (sse.WriteTimeout). Streams end when ctx does.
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
	return shutdown(log, srv, shutdownTimeout,
		lastWrite{done: histDone, late: "history: the last write didn't finish before shutdown; up to five minutes of runs may be lost"},
		remindWrite)
}

// runReminders runs s until its last write is told to start.
func runReminders(s *reminders.Service) lastWrite {
	ctx, stop := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		defer close(done)
		s.Run(ctx)
	}()
	return lastWrite{done: done, late: "reminders: the last write didn't finish before shutdown; the last few seconds' changes may be lost", stop: stop}
}

// lastWrite is a store's write on shutdown: done closes when it is over, and
// late is logged when that takes too long. One that requests can change has a
// stop, which starts the write.
type lastWrite struct {
	done <-chan struct{}
	late string
	stop func()
}

// shutdown closes the server and waits for the last writes, all within limit.
// A write without a stop starts when the signal arrives, while the requests
// finish; one with a stop starts after them, to have what they changed. They
// get half of limit, so one that won't finish doesn't cut a write short: its
// connection is closed, and its client isn't told a change was kept.
func shutdown(log *slog.Logger, srv *http.Server, limit time.Duration, writes ...lastWrite) error {
	c, cancel := context.WithTimeout(context.Background(), limit)
	defer cancel()
	requests, cancelRequests := context.WithTimeout(c, limit/2)
	defer cancelRequests()
	err := srv.Shutdown(requests)
	if err != nil {
		srv.Close()
	}
	for _, w := range writes {
		if w.stop != nil {
			w.stop()
		}
	}
	for _, w := range writes {
		select {
		case <-w.done:
		case <-c.Done():
			select {
			case <-w.done: // both were ready: the write is safe
			default:
				log.Warn(w.late, "waited", limit.String())
			}
		}
	}
	return err
}

// historyEnv are the four Fly secrets the history store needs (the owner
// sets them; docs/live-service.md › How each Caltrain train has run). Their values are never logged.
var historyEnv = []string{"R2_ACCOUNT_ID", "R2_HISTORY_BUCKET", "R2_HISTORY_ACCESS_KEY_ID", "R2_HISTORY_SECRET_ACCESS_KEY"}

// r2FromEnv is the bucket the four secrets name, or nil and the ones missing.
func r2FromEnv() (*history.R2, []string) {
	var missing []string
	for _, k := range historyEnv {
		if os.Getenv(k) == "" {
			missing = append(missing, k)
		}
	}
	if len(missing) > 0 {
		return nil, missing
	}
	return &history.R2{AccountID: os.Getenv("R2_ACCOUNT_ID"), Bucket: os.Getenv("R2_HISTORY_BUCKET"),
		AccessKeyID: os.Getenv("R2_HISTORY_ACCESS_KEY_ID"), SecretAccessKey: os.Getenv("R2_HISTORY_SECRET_ACCESS_KEY")}, nil
}

// newHistory keeps Caltrain's runs in the R2 bucket when all four secrets
// are set, and in memory otherwise (lost on restart, and /healthz says so). A
// replay is never written: its values are illustrative.
func newHistory(log *slog.Logger, loc *time.Location, replay bool, now func() time.Time) *history.Keeper {
	o := history.Options{Location: loc, Replay: replay, Log: log, Now: now}
	r2, missing := r2FromEnv()
	switch {
	case replay:
		o.Why = "a replay is kept in memory only, never written: its values are illustrative"
	case len(missing) == len(historyEnv):
		o.Why = "kept in memory only and lost on restart: the R2 history secrets aren't set"
	case len(missing) > 0:
		o.Why = "kept in memory only and lost on restart: " + strings.Join(missing, ", ") + " not set"
		log.Warn("history: some R2 secrets are set but not all; keeping history in memory only", "missing", missing)
	default:
		o.Store = r2
	}
	if o.Store != nil {
		log.Info("history: keeping Caltrain's runs in R2", "every", history.DefaultEvery.String())
	} else {
		log.Info("history: " + o.Why)
	}
	return history.New(o)
}

const defaultBARTFeed = "https://api.bart.gov/gtfsrt/tripupdate.aspx"

// newTraffic is the traffic layer's refresh. With TOMTOM_API_KEY it fetches
// TomTom's flow tiles (TRAFFIC_EVERY, default 3m; TRAFFIC_TILES_PER_DAY, default
// 13000; TRAFFIC_BASE_URL for tests). Without it, a replay serves the
// illustrative sample (TRAFFIC_SAMPLE, else testdata/traffic/illustrative.json)
// and anything else serves no traffic. The key is never logged.
func newTraffic(log *slog.Logger, replay bool) *traffic.Service {
	o := traffic.Options{
		Every:  envDuration("TRAFFIC_EVERY", 3*time.Minute),
		PerDay: envInt("TRAFFIC_TILES_PER_DAY", 13000),
		Log:    log,
	}
	if key := os.Getenv("TOMTOM_API_KEY"); key != "" {
		f := &traffic.Fetcher{Key: key, BaseURL: os.Getenv("TRAFFIC_BASE_URL")}
		o.Fetch = f.Fetch
		o.Caption = f.Caption
		log.Info("traffic on", "every", o.Every.String(), "tilesPerDay", o.PerDay)
		// The spend assumed at start is a full day at this rate: if that is over the cap, a restart late in the
		// (UTC) day starts capped, and the cap stops fetching for the rest of it anyway.
		if day := len(traffic.Tiles(traffic.BBox, traffic.Zoom)) * int(24*time.Hour/o.Every); day > o.PerDay {
			log.Warn("traffic: TRAFFIC_EVERY spends more tiles a day than TRAFFIC_TILES_PER_DAY; traffic will stop for part of each day",
				"tilesADayAtThisRate", day, "tilesPerDay", o.PerDay)
		}
		return traffic.New(o)
	}
	if replay {
		path := firstExisting(env("TRAFFIC_SAMPLE", ""), "testdata/traffic/illustrative.json", "services/live/testdata/traffic/illustrative.json")
		if b, err := os.ReadFile(path); err == nil {
			o.Sample = b
			log.Info("traffic: serving the illustrative sample", "path", path)
			return traffic.New(o)
		}
		log.Warn("traffic off: no key and no sample", "path", path)
		return traffic.New(o)
	}
	log.Info("traffic off: no key")
	return traffic.New(o)
}

// pollEnv names the variable that sets each feed's interval.
var pollEnv = map[feed.Kind]string{
	feed.TripUpdates: "POLL_TRIP_UPDATES", feed.VehiclePositions: "POLL_VEHICLE_POSITIONS", feed.ServiceAlerts: "POLL_SERVICE_ALERTS",
	feed.RegionalTripUpdates: "POLL_REGIONAL_TRIPUPDATES", feed.RegionalVehiclePositions: "POLL_REGIONAL_VEHICLEPOSITIONS", feed.BARTTripUpdates: "POLL_BART",
}

// intervals applies POLL_INTERVAL (every feed) and then each feed's own
// variable (pollEnv) to def.
func intervals(def server.Intervals) server.Intervals {
	if every := envDuration("POLL_INTERVAL", 0); every > 0 {
		def = server.Same(every)
	}
	out := server.Intervals{}
	for _, k := range server.AllKinds {
		out[k] = envDuration(pollEnv[k], def[k])
	}
	return out
}

// bartSource is BART's own feed at BART_FEED_URL (default BART's), or false
// when the variable is set empty.
func bartSource() (*feed.Open, bool) {
	u, set := os.LookupEnv("BART_FEED_URL")
	if !set {
		u = defaultBARTFeed
	}
	if u == "" {
		return nil, false
	}
	return &feed.Open{URL: u}, true
}

// liveIntervals is DefaultIntervals with the POLL_* variables applied, and
// BART's feed off (0, so it is never polled and /healthz shows it off) when it
// has no source.
func liveIntervals(bartOn bool) server.Intervals {
	iv := intervals(server.DefaultIntervals())
	if !bartOn {
		iv[feed.BARTTripUpdates] = 0
	}
	return iv
}

// quotaFor is the hourly budget for usable keys: 0.9 of what they allow
// (#153), or QUOTA_PER_HOUR when that is set and lower.
func quotaFor(usable, perKey int) int {
	q := server.Quota(usable, perKey)
	if set := envInt("QUOTA_PER_HOUR", 0); set > 0 && set < q {
		q = set
	}
	return q
}

func describe(iv server.Intervals) string {
	var parts []string
	for _, k := range server.AllKinds {
		parts = append(parts, string(k)+"="+iv[k].String())
	}
	return strings.Join(parts, " ")
}

// systemPositions is what each system's feed gives for placing its trains,
// from the measurement (docs/live-service.md › Measured), or
// SYSTEM_POSITIONS ("vta=reported,muni=reported,bart=estimated,ferry=reported").
func systemPositions(log *slog.Logger) map[string]string {
	out := map[string]string{}
	for k, v := range netview.DefaultPositions {
		out[k] = v
	}
	for _, kv := range strings.Split(os.Getenv("SYSTEM_POSITIONS"), ",") {
		sys, pos, ok := strings.Cut(strings.TrimSpace(kv), "=")
		if !ok {
			continue
		}
		switch pos {
		case netview.PositionsReported, netview.PositionsEstimated, netview.PositionsNone:
			out[sys] = pos
		default:
			log.Warn("ignoring SYSTEM_POSITIONS entry", "entry", kv)
		}
	}
	return out
}

// systemNotes are shown on a system's row whatever its feed says.
var systemNotes = map[string]string{}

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
