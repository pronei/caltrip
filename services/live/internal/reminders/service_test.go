package reminders

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/pronei/caltrip/services/live/internal/history"
	"github.com/pronei/caltrip/services/live/internal/merge"
	"github.com/pronei/caltrip/services/live/internal/schedule"
	"github.com/pronei/caltrip/services/live/internal/webpush"
)

type got struct {
	path, topic, urgency, ttl string
	Payload
}

// rig is a Service on a fake clock, sending to a push service of its own.
type rig struct {
	*Service
	t     *testing.T
	op    *Caltrain
	logs  *bytes.Buffer
	key   *ecdh.PrivateKey
	auth  []byte
	base  string
	store *history.Fake

	mu     sync.Mutex
	now    time.Time
	status int
	got    []got
	// during, when set, runs in the push service while a message is being taken.
	during func(path string)
}

var pacific = func() *time.Location {
	l, err := time.LoadLocation("America/Los_Angeles")
	if err != nil {
		panic(err)
	}
	return l
}()

// Monday 2026-12-28: train 526 leaves San Francisco at 6:20 PM.
func at(h, m int) time.Time { return time.Date(2026, 12, 28, h, m, 0, 0, pacific) }

func newRig(t *testing.T, change ...func(*Options)) *rig {
	t.Helper()
	sched, err := schedule.Load("../../../../packages/data/generated/caltrain.json")
	if err != nil {
		t.Fatal(err)
	}
	r := &rig{t: t, op: NewCaltrain(sched), logs: &bytes.Buffer{}, now: at(17, 0), status: 201, auth: make([]byte, 16), store: history.NewFake()}
	rand.Read(r.auth)
	if r.key, err = ecdh.P256().GenerateKey(rand.Reader); err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		body, _ := io.ReadAll(q.Body)
		var p Payload
		if err := json.Unmarshal(r.open(body), &p); err != nil {
			t.Error(err)
		}
		if r.during != nil {
			r.during(q.URL.Path)
		}
		r.mu.Lock()
		defer r.mu.Unlock()
		r.got = append(r.got, got{q.URL.Path, q.Header.Get("Topic"), q.Header.Get("Urgency"), q.Header.Get("TTL"), p})
		w.WriteHeader(r.status)
	}))
	t.Cleanup(srv.Close)
	r.base = srv.URL
	keys, err := webpush.Generate()
	if err != nil {
		t.Fatal(err)
	}
	o := Options{Operators: map[string]Operator{"caltrain": r.op}, Store: r.store, Now: r.clock,
		Hosts: ParseHosts(strings.TrimPrefix(srv.URL, "https://")),
		Push:  &webpush.Sender{Keys: keys, Subject: "https://caltrip.pages.dev", Client: srv.Client()},
		Log:   slog.New(slog.NewTextHandler(r.logs, nil))}
	for _, c := range change {
		c(&o)
	}
	r.Service = New(o)
	return r
}

func (r *rig) clock() time.Time { r.mu.Lock(); defer r.mu.Unlock(); return r.now }

// open decrypts a message as the browser would.
func (r *rig) open(msg []byte) []byte {
	as, err := ecdh.P256().NewPublicKey(msg[21:86])
	if err != nil {
		r.t.Error(err)
		return nil
	}
	secret, _ := r.key.ECDH(as)
	ikm, _ := hkdf.Key(sha256.New, secret, r.auth, "WebPush: info\x00"+string(r.key.PublicKey().Bytes())+string(msg[21:86]), 32)
	cek, _ := hkdf.Key(sha256.New, ikm, msg[:16], "Content-Encoding: aes128gcm\x00", 16)
	nonce, _ := hkdf.Key(sha256.New, ikm, msg[:16], "Content-Encoding: nonce\x00", 12)
	block, _ := aes.NewCipher(cek)
	gcm, _ := cipher.NewGCM(block)
	plain, err := gcm.Open(nil, nonce, msg[86:], nil)
	if err != nil {
		r.t.Error(err)
		return nil
	}
	return plain[:len(plain)-1]
}

func (r *rig) request(sub, trip, stop string, scheduledAt time.Time, lead int) Request {
	var q Request
	q.Subscription.Endpoint = r.base + "/" + sub
	q.Subscription.Keys.P256dh = base64.RawURLEncoding.EncodeToString(r.key.PublicKey().Bytes())
	q.Subscription.Keys.Auth = base64.RawURLEncoding.EncodeToString(r.auth)
	q.Kind, q.Operator, q.Trip, q.Stop = "depart", "caltrain", trip, stop
	q.ScheduledAt, q.LeadMinutes = scheduledAt.Format(time.RFC3339), &lead
	return q
}

func (r *rig) put(sub string, lead int) Answer {
	r.t.Helper()
	a, _, err := r.Put(r.request(sub, "526", "san-francisco", at(18, 20), lead), "")
	if err != nil {
		r.t.Fatal(err)
	}
	return a
}

// live makes 511's latest copy: train 526 at San Francisco as d says, published
// at asOf.
func (r *rig) live(asOf time.Time, stale bool, d merge.Departure, trip merge.TripView) {
	d.Train, d.ScheduledAt = "526", at(18, 20)
	h := merge.Header{AsOf: &asOf, Stale: stale, Source: "511"}
	r.Observe(&merge.State{Header: h, Stations: map[string]*merge.StationView{"san-francisco": {Departures: []merge.Departure{d}}},
		Trips: map[string]*merge.TripView{"526": &trip}})
}

func expected(t time.Time) merge.Departure {
	return merge.Departure{ExpectedAt: &t, Status: "scheduled", Provenance: merge.FromLive}
}

// tick moves the clock and returns what was sent then.
func (r *rig) tick(now time.Time) []got {
	r.mu.Lock()
	r.now, r.got = now, nil
	r.mu.Unlock()
	r.Tick(context.Background())
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.got
}

func (r *rig) pendingIs(n int) {
	r.t.Helper()
	if h := r.Health(); h.Pending != n {
		r.t.Errorf("%d pending, want %d", h.Pending, n)
	}
}

func one(t *testing.T, g []got, title, body string) got {
	t.Helper()
	if len(g) != 1 {
		t.Fatalf("%d messages, want one", len(g))
	}
	if g[0].Title != title || g[0].Body != body {
		t.Errorf("message = %q / %q\n   want  %q / %q", g[0].Title, g[0].Body, title, body)
	}
	return g[0]
}

func TestTimetableReminder(t *testing.T) {
	r := newRig(t)
	a := r.put("a", 10)
	if len(a.ID) != 22 || a.Basis != "timetable" || !a.FireAt.Equal(at(18, 10)) || !a.ExpiresAt.Equal(at(18, 35)) || a.Illustrative {
		t.Errorf("answer = %+v", a)
	}
	if g := r.tick(at(18, 9)); len(g) != 0 {
		t.Fatalf("rang early: %+v", g)
	}
	g := one(t, r.tick(at(18, 10)), "Train 526 leaves at 6:20 PM", "In about 10 min from San Francisco. Timetable time: no live times right now.")
	if g.V != 1 || g.ID != a.ID || g.Tag != "caltrip-r-"+a.ID || g.URL != "/" || g.topic != a.ID || g.urgency != "high" || g.ttl != "720" {
		t.Errorf("message = %+v", g)
	}
	r.pendingIs(0)
	if g := r.tick(at(18, 11)); len(g) != 0 {
		t.Error("rang twice")
	}
}

func TestLiveTimeMovesTheReminder(t *testing.T) {
	r := newRig(t)
	r.live(at(16, 59), false, expected(at(18, 24)), merge.TripView{})
	if a := r.put("a", 10); a.Basis != "live" || !a.FireAt.Equal(at(18, 14)) {
		t.Errorf("answer = %+v", a)
	}
	r.live(at(18, 13), false, expected(at(18, 24).Add(40*time.Second)), merge.TripView{})
	if g := r.tick(at(18, 14)); len(g) != 0 {
		t.Fatal("rang before the live time's lead")
	}
	one(t, r.tick(at(18, 15)), "Train 526 leaves at 6:24 PM", "In about 10 min from San Francisco, 4 min late. Live from 511 at 6:13 PM.")
	r.pendingIs(0)

	r.put("b", 5)
	r.live(at(18, 14), false, expected(at(18, 20)), merge.TripView{})
	one(t, r.tick(at(18, 15)), "Train 526 leaves at 6:20 PM", "In about 5 min from San Francisco, on time. Live from 511 at 6:14 PM.")
}

func TestStaleCopyFallsBackToTheTimetable(t *testing.T) {
	r := newRig(t)
	r.put("a", 10)
	r.live(at(18, 5), true, expected(at(18, 24)), merge.TripView{})
	one(t, r.tick(at(18, 10)), "Train 526 leaves at 6:20 PM", "In about 10 min from San Francisco. Timetable time: no live times right now.")
	// A fresh copy that says nothing about the train is no live time either.
	r.put("b", 5)
	r.live(at(18, 14), false, merge.Departure{Status: "scheduled", Provenance: merge.FromSchedule}, merge.TripView{})
	one(t, r.tick(at(18, 15)), "Train 526 leaves at 6:20 PM", "In about 5 min from San Francisco. Timetable time: no live times right now.")
}

func TestCancelled(t *testing.T) {
	r := newRig(t)
	r.put("a", 10)
	gone := merge.Departure{Status: "cancelled", Provenance: merge.FromLive}
	r.live(at(17, 10), false, gone, merge.TripView{Status: "cancelled"})
	if g := r.tick(at(17, 19)); len(g) != 0 {
		t.Fatal("told more than an hour ahead")
	}
	g := one(t, r.tick(at(17, 20)), "Train 526 is cancelled", "The 6:20 PM from San Francisco. From 511 at 5:10 PM.")
	if g.ttl != "3720" {
		t.Errorf("TTL = %s", g.ttl)
	}
	r.pendingIs(0)
	// Set once 511 has said so: refused, and nothing is stored.
	if _, _, err := r.Put(r.request("b", "526", "san-francisco", at(18, 20), 10), ""); err != Cancelled {
		t.Errorf("a cancelled train: %v", err)
	}
	skips := merge.TripView{Status: "running", Stops: []merge.TripStop{{StationID: "san-francisco", ScheduledAt: at(18, 20), Status: "skipped"}}}
	r.live(at(17, 25), false, gone, skips)
	if _, _, err := r.Put(r.request("b", "526", "san-francisco", at(18, 20), 10), ""); err != Cancelled {
		t.Errorf("a skipped stop: %v", err)
	}
	r.pendingIs(0)

	// The train runs, but not to a stop a reminder was set for; a longer lead is
	// told that much earlier, and changing the lead then is refused.
	r = newRig(t)
	r.mu.Lock()
	r.now = at(16, 0)
	r.mu.Unlock()
	r.put("c", 90)
	r.live(at(16, 40), false, gone, skips)
	if _, _, err := r.Put(r.request("c", "526", "san-francisco", at(18, 20), 10), ""); err != Cancelled {
		t.Errorf("a new lead: %v", err)
	}
	r.pendingIs(1)
	one(t, r.tick(at(16, 50)), "Train 526 won't stop at San Francisco", "The 6:20 PM from San Francisco. From 511 at 4:40 PM.")
}

func TestReplaySaysSo(t *testing.T) {
	r := newRig(t, func(o *Options) { o.Replay, o.Store, o.StoreWhy = true, nil, "a replay" })
	if a := r.put("a", 10); !a.Illustrative {
		t.Error("the answer doesn't say it is a replay")
	}
	r.put("b", 5)
	r.live(at(18, 13), false, expected(at(18, 24)), merge.TripView{})
	one(t, r.tick(at(18, 14)), "Train 526 leaves at 6:24 PM", "In about 10 min from San Francisco, 4 min late. From 511 at 6:13 PM. Replayed 511 recording (illustrative).")
	r.live(at(18, 13), false, merge.Departure{Status: "cancelled", Provenance: merge.FromIllustrative}, merge.TripView{Status: "cancelled"})
	one(t, r.tick(at(18, 14)), "Train 526 is cancelled", "The 6:20 PM from San Francisco. From 511 at 6:13 PM. Replayed 511 recording (illustrative).")
	r.Sync(context.Background()) // no store: nothing to do
	if h := r.Health(); h.Kept || h.Note == "" || h.Sent != 2 {
		t.Errorf("health = %+v", h)
	}
}

// A subscription that has ended takes its reminders with it, and nobody else's.
func TestGoneEndpoint(t *testing.T) {
	for _, status := range []int{404, 410} {
		r := newRig(t)
		r.put("gone", 60)
		if _, _, err := r.Put(r.request("gone", "526", "22nd-street", at(18, 24), 10), ""); err != nil {
			t.Fatal(err)
		}
		r.put("here", 10)
		r.status = status
		if g := r.tick(at(17, 20)); len(g) != 1 {
			t.Fatalf("%d messages", len(g))
		}
		r.pendingIs(1)
		if l := r.logs.String(); strings.Contains(l, r.base) || strings.Contains(l, "/gone") || !strings.Contains(l, endpointHash(r.base+"/gone")) {
			t.Errorf("logs = %s", l)
		}
	}
}

func TestRetriesAndRefusals(t *testing.T) {
	for _, status := range []int{429, 500, 503, 302, 401, 403} {
		r := newRig(t)
		r.put("a", 10)
		r.status = status
		for i := range 3 {
			if g := r.tick(at(18, 10).Add(time.Duration(i) * Every)); len(g) != 1 {
				t.Fatalf("HTTP %d, try %d: %d messages", status, i, len(g))
			}
			r.pendingIs(1)
		}
		if isError := strings.Contains(r.logs.String(), "level=ERROR"); isError != (status == 401 || status == 403) {
			t.Errorf("HTTP %d: logged as an error: %v", status, isError)
		}
		if h := r.Health(); h.Failures != 3 || !strings.Contains(h.LastError, "HTTP ") || h.Sent != 0 {
			t.Errorf("health = %+v", h)
		}
		r.status = 201
		if g := r.tick(at(18, 11)); len(g) != 1 {
			t.Error("not sent once the push service took it")
		}
		r.pendingIs(0)
		if h := r.Health(); h.LastError != "" || h.Sent != 1 {
			t.Errorf("health after = %+v", h)
		}
	}
}

func TestExpiry(t *testing.T) {
	r := newRig(t)
	r.put("a", 10)
	r.status = 503
	r.tick(at(18, 21))
	// Two minutes past its departure there is nothing worth saying.
	if g := r.tick(at(18, 22)); len(g) != 0 {
		t.Errorf("sent after the train left: %+v", g)
	}
	r.pendingIs(1)
	r.tick(at(18, 34))
	r.pendingIs(1)
	r.tick(at(18, 35))
	r.pendingIs(0)

	// 511 says the train has been and gone: nothing is sent.
	r = newRig(t)
	r.put("a", 10)
	r.live(at(18, 20), false, merge.Departure{Status: "departed", Provenance: merge.FromLive}, merge.TripView{})
	if g := r.tick(at(18, 21)); len(g) != 0 {
		t.Errorf("sent for a train that has left: %+v", g)
	}
	r.pendingIs(1)
}

// A train so late that its time comes after the reminder expires still rings,
// just before then.
func TestVeryLateTrainRingsBeforeTheReminderExpires(t *testing.T) {
	r := newRig(t)
	r.live(at(17, 0), false, expected(at(19, 5)), merge.TripView{})
	if a := r.put("a", 10); !a.FireAt.Equal(at(18, 34)) {
		t.Errorf("answer = %+v", a)
	}
	r.live(at(18, 33), false, expected(at(19, 5)), merge.TripView{})
	if g := r.tick(at(18, 33)); len(g) != 0 {
		t.Fatal("rang too early")
	}
	one(t, r.tick(at(18, 34)), "Train 526 leaves at 7:05 PM", "In about 31 min from San Francisco, 45 min late. Live from 511 at 6:33 PM.")
}

func TestPutRefusals(t *testing.T) {
	r := newRig(t)
	ok := func() Request { return r.request("a", "526", "san-francisco", at(18, 20), 10) }
	for _, c := range []struct {
		name   string
		change func(*Request)
		want   Code
	}{
		{"kind", func(q *Request) { q.Kind = "approach" }, BadRequest},
		{"no lead", func(q *Request) { q.LeadMinutes = nil }, BadRequest},
		{"time", func(q *Request) { q.ScheduledAt = "18:20" }, BadRequest},
		{"key", func(q *Request) { q.Subscription.Keys.P256dh = "AAAA" }, BadRequest},
		{"auth", func(q *Request) { q.Subscription.Keys.Auth = "" }, BadRequest},
		{"no endpoint", func(q *Request) { q.Subscription.Endpoint = "" }, BadRequest},
		{"host", func(q *Request) { q.Subscription.Endpoint = "https://example.com/x" }, EndpointHost},
		{"http", func(q *Request) { q.Subscription.Endpoint = "http://fcm.googleapis.com/x" }, EndpointHost},
		{"operator", func(q *Request) { q.Operator = "bart" }, BadOperator},
		{"trip", func(q *Request) { q.Trip = "9999" }, UnknownTrip},
		{"stop", func(q *Request) { q.Stop = "atlantis" }, Mismatch},
		{"made-up time", func(q *Request) { q.ScheduledAt = at(18, 21).Format(time.RFC3339) }, Mismatch},
		{"a day it doesn't run", func(q *Request) { q.ScheduledAt = time.Date(2027, 1, 2, 18, 20, 0, 0, pacific).Format(time.RFC3339) }, Mismatch},
		{"zero lead", func(q *Request) { *q.LeadMinutes = 0 }, BadLead},
		{"long lead", func(q *Request) { *q.LeadMinutes = 121 }, BadLead},
		{"too soon", func(q *Request) { *q.LeadMinutes = 80 }, Past},
		{"too far", func(q *Request) { q.ScheduledAt = at(18, 20).AddDate(0, 0, 7).Format(time.RFC3339) }, TooFar},
	} {
		q := ok()
		c.change(&q)
		if _, _, err := r.Put(q, ""); err != c.want {
			t.Errorf("%s: %v, want %v", c.name, err, c.want)
		}
	}
	r.pendingIs(0)
	// The terminus: nothing departs it.
	last := ""
	for _, tr := range r.op.sched.TrainsByNumber("526") {
		last = tr.Stops[len(tr.Stops)-1].StationID
		_, arr := r.op.sched.StopTimes(tr, len(tr.Stops)-1, r.op.sched.ServiceDay(at(18, 20)))
		if _, _, err := r.Put(r.request("a", "526", last, arr, 10), ""); err != Mismatch {
			t.Errorf("at the terminus: %v", err)
		}
	}
	// The same instant in another zone is the same reminder, with its lead changed.
	first := r.put("a", 10)
	q := ok()
	q.ScheduledAt, *q.LeadMinutes = at(18, 20).UTC().Format(time.RFC3339), 20
	a, created, err := r.Put(q, "")
	if err != nil || created || a.ID != first.ID || !a.FireAt.Equal(at(18, 0)) {
		t.Errorf("again = %+v, %v, %v", a, created, err)
	}
	r.pendingIs(1)
	r.Delete(a.ID)
	r.Delete("nothing")
	r.pendingIs(0)
}

func TestLimits(t *testing.T) {
	r := newRig(t)
	n := 0
	for _, tr := range r.op.sched.Trains {
		if n > PerEndpoint {
			break
		}
		_, dep := r.op.sched.StopTimes(tr, 0, r.op.sched.ServiceDay(at(0, 0)))
		if dep.Before(at(18, 0)) || !r.op.sched.RunsOn(tr, r.op.sched.ServiceDay(at(0, 0))) {
			continue
		}
		n++
		_, _, err := r.Put(r.request("a", string(tr.Number), tr.Stops[0].StationID, dep, 10), "")
		if n <= PerEndpoint && err != nil || n > PerEndpoint && err != TooMany {
			t.Errorf("reminder %d: %v", n, err)
		}
	}
	for i := len(r.pending); i < Max; i++ {
		id := string(rune('A'+i%26)) + time.Duration(i).String()
		r.pending[id] = &Reminder{ID: id, Endpoint: id, client: id}
	}
	if _, _, err := r.Put(r.request("b", "526", "san-francisco", at(18, 20), 10), ""); err != Full {
		t.Errorf("past the limit: %v", err)
	}
	for c, want := range map[Code]int{Full: 503, PushOff: 503, TooMany: 409, BadRequest: 400, Past: 422} {
		if c.Status() != want {
			t.Errorf("%s is HTTP %d, want %d", c, c.Status(), want)
		}
	}
}

func TestHostAllowed(t *testing.T) {
	for e, want := range map[string]bool{
		"https://fcm.googleapis.com/fcm/send/x":              true,
		"https://FCM.googleapis.com:443/x":                   true,
		"https://updates.push.services.mozilla.com/wpush/v2": true,
		"https://web.push.apple.com/x":                       true,
		"https://sin.notify.windows.com/w/?token=x":          true,
		"https://push.apple.com/x":                           false,
		"https://evilpush.apple.com.example.com/x":           false,
		"https://fcm.googleapis.com.example.com/x":           false,
		"https://fcm.googleapis.com:8443/x":                  false,
		"https://fcm.googleapis.com@example.com/x":           false,
		"https://user@fcm.googleapis.com/x":                  false,
		"http://web.push.apple.com/x":                        false,
		"https://127.0.0.1/x":                                false,
		"https://[::1]/x":                                    false,
		"":                                                   false,
	} {
		if got := hostAllowed(e, pushHosts); got != want {
			t.Errorf("%q: %v", e, got)
		}
	}
	if h := ParseHosts(" Push.example.net, ,*.x.dev"); len(h) != 2 || !hostAllowed("https://push.example.net/a", h) || !hostAllowed("https://a.x.dev/a", h) {
		t.Errorf("hosts = %v", h)
	}
}

func TestNoKey(t *testing.T) {
	r := newRig(t, func(o *Options) { o.Push, o.Why = nil, "no key" })
	if _, on := r.PublicKey(); on {
		t.Error("offers a key")
	}
	if _, _, err := r.Put(r.request("a", "526", "san-francisco", at(18, 20), 10), ""); err != PushOff {
		t.Error(err)
	}
	r.Tick(context.Background())
	if h := r.Health(); h.On || h.Why != "no key" {
		t.Errorf("health = %+v", h)
	}
	var none *Service
	none.Observe(nil)
	none.Delete("x")
	if _, on := none.PublicKey(); on {
		t.Error("nil service offers a key")
	}
}

func TestRestartReadsBackTheStore(t *testing.T) {
	ctx := context.Background()
	r := newRig(t)
	r.Sync(ctx)
	if r.store.Puts != 0 {
		t.Error("wrote with nothing changed")
	}
	a := r.put("a", 10)
	r.put("b", 20)
	r.Sync(ctx)
	b, ok := r.store.Object("push/reminders.json")
	if !ok || !strings.HasPrefix(string(b), `{"v":1,"reminders":[{"id":`) {
		t.Fatalf("object = %s", b)
	}

	again := newRig(t, func(o *Options) { o.Store = r.store })
	again.hosts, again.key, again.auth = r.hosts, r.key, r.auth
	again.Sync(ctx)
	again.pendingIs(2)
	if again.pending[a.ID].LeadMinutes != 10 || !again.pending[a.ID].ScheduledAt.Equal(at(18, 20)) {
		t.Errorf("read back %+v", again.pending[a.ID])
	}
	again.Delete(a.ID)
	again.Sync(ctx)
	b, _ = r.store.Object("push/reminders.json")
	if strings.Contains(string(b), a.ID) {
		t.Error("a deleted reminder is still stored")
	}
}

// Nothing is written before the store has been read, and what was removed
// meanwhile doesn't come back with it.
func TestNeverWritesBeforeReading(t *testing.T) {
	ctx := context.Background()
	r := newRig(t)
	a := r.put("a", 10)
	r.put("b", 10)
	r.Sync(ctx)
	before, _ := r.store.Object(Object)

	again := newRig(t, func(o *Options) { o.Store = r.store })
	again.hosts, again.base = r.hosts, r.base
	r.store.Fail = errors.New("history: r2 get push/reminders.json: HTTP 500")
	again.Sync(ctx)
	puts := r.store.Puts
	c := again.put("c", 10)
	again.Delete(a.ID)
	again.Sync(ctx)
	if r.store.Puts != puts {
		t.Error("wrote before the store was read")
	}
	if h := again.Health(); !h.Unread || h.StoreFailures != 2 || !strings.Contains(h.StoreLastError, "HTTP 500") {
		t.Errorf("health = %+v", h)
	}
	r.store.Fail = nil
	if now, _ := r.store.Object(Object); !bytes.Equal(now, before) {
		t.Error("the store changed")
	}
	again.Sync(ctx)
	again.pendingIs(2)
	if again.pending[a.ID] != nil || again.pending[c.ID] == nil {
		t.Error("the deleted reminder came back, or the new one was lost")
	}

	// What can never be read is replaced by the next change, not kept for ever.
	for name, get := range map[string]func(){
		"another version": func() { r.store.Objects[Object] = []byte(`{"v":2}`) },
		"corrupt":         func() { r.store.Objects[Object] = []byte(`{"v":1,"reminders":[{"id":`) },
		"too large":       func() { r.store.Fail = fmt.Errorf("history: r2 get: %w", history.ErrTooLarge) },
	} {
		r.store.Fail = nil
		get()
		third := newRig(t, func(o *Options) { o.Store = r.store })
		puts := r.store.Puts
		third.Sync(ctx)
		third.Sync(ctx)
		r.store.Fail = nil
		if h := third.Health(); h.Unread || h.Pending != 0 || h.StoreLastError == "" || strings.Count(third.logs.String(), "level=ERROR") != 1 || r.store.Puts != puts {
			t.Errorf("%s: health = %+v, %d writes, logs %s", name, h, r.store.Puts-puts, third.logs)
		}
		d := third.put("d", 10)
		third.Sync(ctx)
		if b, _ := r.store.Object(Object); !strings.Contains(string(b), d.ID) || !json.Valid(b) || third.Health().StoreLastError != "" {
			t.Errorf("%s: not replaced: %s", name, b)
		}
	}
}

// The size counted is the size written, whatever is in the endpoint.
func TestStoredSizeIsMeasured(t *testing.T) {
	r := newRig(t)
	r.put("a", 10)
	r.put("b", 10)
	r.Sync(context.Background())
	// A stored one could still have characters json.Marshal escapes.
	amp := &Reminder{ID: "x", Endpoint: "https://x.notify.windows.com/?" + strings.Repeat("&", 900)}
	amp.measure()
	r.mu.Lock()
	r.pending["x"] = amp
	r.ver++
	r.mu.Unlock()
	r.write(context.Background())
	b, _ := r.store.Object(Object)
	want := len(`{"v":1,"reminders":[]}`) - 1 // no comma after the last
	for _, p := range r.pending {
		want += p.bytes
	}
	if len(b) != want || strings.Contains(string(b), `\u0026`) {
		t.Errorf("wrote %d bytes, counted %d", len(b), want)
	}
	amp.bytes = maxStored
	if _, _, err := r.Put(r.request("c", "526", "san-francisco", at(18, 20), 10), ""); err != Full {
		t.Errorf("past the size limit: %v", err)
	}
}

func TestWellFormed(t *testing.T) {
	long := "https://fcm.googleapis.com/fcm/send/"
	for e, want := range map[string]bool{
		"https://fcm.googleapis.com/fcm/send/dQw4:APA91b-_x":                true,
		"https://fcm.googleapis.com/wp/dQw4:APA91b-_x":                      true,
		"https://updates.push.services.mozilla.com/wpush/v2/gAAAA-_x==":     true,
		"https://web.push.apple.com/QGuQyavXutnMH-_x":                       true,
		"https://wns2-par02p.notify.windows.com/w/?token=BQYAAA%2bx%2fy%3d": true,
		long + strings.Repeat("a", maxEndpoint-len(long)):                   true,
		long + strings.Repeat("a", maxEndpoint-len(long)+1):                 false,
		long + "&&&&":                            false,
		long + "a b":                             false,
		long + "a\n":                             false,
		long + "é":                               false,
		long + "a%2":                             false,
		long + "x?token=a":                       false,
		long + "x?":                              false,
		long + "x#a":                             false,
		"https://user@web.push.apple.com/x":      false,
		"https://x.notify.windows.com/w/?token=": false,
		"https://x.notify.windows.com/w/?token=a&b=c":         false,
		"https://x.notify.windows.com/w/?token=a%zz":          false,
		"https://x.notify.windows.com/w/?other=a":             false,
		"https://x.notify.windows.com.example.com/w/?token=a": false,
		"": false,
	} {
		if got := wellFormed(e); got != want {
			t.Errorf("%.80q: %v", e, got)
		}
	}
}

func TestOneClientsShare(t *testing.T) {
	r := newRig(t)
	put := func(sub, client string) (Answer, error) {
		a, _, err := r.Put(r.request(sub, "526", "san-francisco", at(18, 20), 10), client)
		return a, err
	}
	var last Answer
	for i := range PerClient {
		a, err := put(fmt.Sprint("p", i), "home")
		if err != nil {
			t.Fatal(err)
		}
		last = a
	}
	// Now is 5 PM and the first expires at 6:35.
	if _, err := put("more", "home"); err != (Limited{95 * time.Minute}) {
		t.Errorf("past the pending limit: %v", err)
	}
	if _, err := put("p0", "home"); err != nil {
		t.Errorf("changing one already set: %v", err)
	}
	if _, err := put("other", "elsewhere"); err != nil {
		t.Errorf("another address: %v", err)
	}
	for i := PerClient; i < DailyPerClient; i++ {
		r.Delete(last.ID)
		a, err := put(fmt.Sprint("q", i), "home")
		if err != nil {
			t.Fatal(i, err)
		}
		last = a
	}
	r.Delete(last.ID)
	_, err := put("more", "home")
	if l, ok := err.(Limited); !ok || l.Wait <= 23*time.Hour || l.Wait > day {
		t.Errorf("past the day's limit: %v", err)
	}
	c := r.daily["home"]
	c.since = c.since.Add(-day)
	r.daily["home"] = c
	if _, err := put("more", "elsewhere-too"); err != nil || len(r.daily) != 2 {
		t.Errorf("%v; %d days counted after one was over", err, len(r.daily))
	}
	if _, err := put("again", "home"); err != nil {
		t.Errorf("the next day: %v", err)
	}
	r.Sync(context.Background())
	if b, _ := r.store.Object(Object); strings.Contains(string(b), "home") || strings.Contains(r.logs.String(), "home") {
		t.Error("the client's hash was stored or logged")
	}
}

// A message refused for what it is isn't tried for ever.
func TestRefusedThreeTimesIsDropped(t *testing.T) {
	r := newRig(t)
	r.put("a", 10)
	r.put("b", 10)
	r.status = 400
	for i := range 3 {
		r.pendingIs(2)
		if g := r.tick(at(18, 10).Add(time.Duration(i) * Every)); len(g) != 2 {
			t.Fatalf("try %d: %d messages", i, len(g))
		}
	}
	r.pendingIs(0)
	if l := r.logs.String(); strings.Count(l, "level=WARN") != 1 || strings.Contains(l, "level=ERROR") {
		t.Errorf("logs = %s", l)
	}
	if h := r.Health(); h.Dropped != 2 || h.Failures != 6 || !strings.Contains(h.LastError, "HTTP 400") {
		t.Errorf("health = %+v", h)
	}
	// Our key's refusals are one line a tick, whatever the count.
	r = newRig(t)
	r.put("a", 10)
	r.put("b", 10)
	r.status = 403
	r.tick(at(18, 10))
	if l := r.logs.String(); strings.Count(l, "level=ERROR") != 1 {
		t.Errorf("logs = %s", l)
	}
	r.pendingIs(2)
}

// queue sets one reminder more than are sent at once, all due at 6:10 PM, and
// runs meanwhile while the last waits for a slot. It returns that one's answer
// and what was sent for it.
func (r *rig) queue(meanwhile func(last Answer)) (Answer, []got) {
	r.t.Helper()
	left := map[string]Answer{}
	for i := range atOnce + 1 {
		sub := fmt.Sprint("q", i)
		left["/"+sub] = r.put(sub, 10)
	}
	var mu sync.Mutex
	var last Answer
	full := make(chan struct{})
	r.during = func(path string) {
		mu.Lock()
		delete(left, path)
		if len(left) == 1 {
			for _, last = range left {
			}
			meanwhile(last)
			close(full)
		}
		mu.Unlock()
		<-full
	}
	var its []got
	for _, g := range r.tick(at(18, 10)) {
		if g.ID == last.ID {
			its = append(its, g)
		}
	}
	return last, its
}

// A message that waited for its turn is written when its turn comes.
func TestQueuedMessageIsWrittenWhenItIsSent(t *testing.T) {
	r := newRig(t)
	clock := func(now time.Time) func(Answer) {
		return func(Answer) {
			r.mu.Lock()
			defer r.mu.Unlock()
			r.now = now
		}
	}
	_, g := r.queue(clock(at(18, 15)))
	if m := one(t, g, "Train 526 leaves at 6:20 PM", "In about 5 min from San Francisco. Timetable time: no live times right now."); m.ttl != "420" {
		t.Errorf("TTL = %s", m.ttl)
	}
	r.pendingIs(0)

	r = newRig(t)
	if _, g := r.queue(clock(at(18, 22))); len(g) != 0 {
		t.Errorf("sent after the train left: %+v", g)
	}
	r.pendingIs(1)
}

func TestQueuedMessageIsNotSentOnceDeletedOrChanged(t *testing.T) {
	r := newRig(t)
	if _, g := r.queue(func(last Answer) { r.Delete(last.ID) }); len(g) != 0 {
		t.Errorf("sent after it was deleted: %+v", g)
	}
	r.pendingIs(0)

	r = newRig(t)
	last, g := r.queue(func(last Answer) {
		r.Service.mu.Lock()
		sub := strings.TrimPrefix(r.pending[last.ID].Endpoint, r.base+"/")
		r.Service.mu.Unlock()
		r.put(sub, 5)
	})
	if len(g) != 0 {
		t.Errorf("sent at the old lead: %+v", g)
	}
	r.pendingIs(1)
	r.during = nil
	if g := one(t, r.tick(at(18, 15)), "Train 526 leaves at 6:20 PM", "In about 5 min from San Francisco. Timetable time: no live times right now."); g.ID != last.ID {
		t.Errorf("message = %+v", g)
	}
}

// The answer to a message says nothing about a reminder set in its place while
// it was being sent.
func TestNewLeadDuringASendIsKept(t *testing.T) {
	for _, status := range []int{201, 400} {
		r := newRig(t)
		a := r.put("a", 10)
		r.pending[a.ID].refused = refusals - 1
		r.status = status
		r.during = func(string) { r.put("a", 5) }
		if g := r.tick(at(18, 10)); len(g) != 1 {
			t.Fatalf("HTTP %d: %d messages", status, len(g))
		}
		r.pendingIs(1)
		r.during, r.status = nil, 201
		if g := r.tick(at(18, 15)); len(g) != 1 {
			t.Errorf("HTTP %d: the new lead rang %d times", status, len(g))
		}
		r.pendingIs(0)
	}
}

// Removing a reminder the store hasn't given back yet is written once it has.
func TestDeleteBeforeReadingIsStored(t *testing.T) {
	ctx := context.Background()
	r := newRig(t)
	a := r.put("a", 10)
	b := r.put("b", 10)
	r.Sync(ctx)
	puts := r.store.Puts

	again := newRig(t, func(o *Options) { o.Store = r.store })
	again.hosts = r.hosts
	r.store.Fail = errors.New("history: r2 get push/reminders.json: HTTP 500")
	again.Delete(a.ID)
	again.Sync(ctx)
	if r.store.Puts != puts {
		t.Error("wrote before the store was read")
	}
	r.store.Fail = nil
	again.Sync(ctx)
	again.pendingIs(1)
	if o, _ := r.store.Object(Object); strings.Contains(string(o), a.ID) || !strings.Contains(string(o), b.ID) {
		t.Errorf("stored = %s", o)
	}
}

// Run writes about two seconds after a change, and once more on the way out.
func TestRunWritesAfterAChangeAndOnShutdown(t *testing.T) {
	r := newRig(t)
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { defer close(done); r.Run(ctx) }()
	r.put("a", 10)
	has := func(sub string) bool {
		b, _ := r.store.Object(Object)
		return strings.Contains(string(b), r.base+"/"+sub+`"`)
	}
	for start := time.Now(); !has("a"); time.Sleep(20 * time.Millisecond) {
		if time.Since(start) > 10*time.Second {
			t.Fatal("not written")
		}
	}
	r.put("b", 10)
	cancel()
	<-done
	if !has("b") {
		t.Error("the last change wasn't written on shutdown")
	}
}
