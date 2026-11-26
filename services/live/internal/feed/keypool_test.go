package feed

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// Round-robin cycles the keys in order: an incrementing index mod N, nothing
// random. A single key always hands back that same key, as before the pool.
func TestKeyPoolRoundRobin(t *testing.T) {
	p := NewKeyPool([]string{"k1", "k2", "k3"}, 60)
	var got []string
	for i := 0; i < 7; i++ {
		k, err := p.Next()
		if err != nil {
			t.Fatal(err)
		}
		got = append(got, k)
	}
	want := []string{"k1", "k2", "k3", "k1", "k2", "k3", "k1"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("round-robin = %v, want %v", got, want)
	}

	one := NewKeyPool([]string{"only"}, 60)
	for i := 0; i < 5; i++ {
		if k, err := one.Next(); err != nil || k != "only" {
			t.Fatalf("single key fetch %d = %q, %v", i, k, err)
		}
	}
}

// A key at its hourly limit is skipped; the others keep serving, still in order.
func TestKeyPoolSkipsExhaustedKey(t *testing.T) {
	now := time.Date(2030, 1, 1, 12, 0, 0, 0, time.UTC)
	p := NewKeyPool([]string{"k1", "k2", "k3"}, 2)
	p.now = func() time.Time { return now }

	// Spend k1's two requests by hand so only k1 is exhausted.
	p.keys[0].used = []time.Time{now.Add(-time.Minute), now.Add(-time.Minute)}

	var got []string
	for i := 0; i < 4; i++ {
		k, err := p.Next()
		if err != nil {
			t.Fatal(err)
		}
		got = append(got, k)
	}
	if want := []string{"k2", "k3", "k2", "k3"}; !reflect.DeepEqual(got, want) {
		t.Errorf("with k1 exhausted = %v, want %v", got, want)
	}

	// An hour on, k1's window has slid clear and it serves again.
	now = now.Add(time.Hour + time.Second)
	seen := map[string]bool{}
	for i := 0; i < 3; i++ {
		k, err := p.Next()
		if err != nil {
			t.Fatal(err)
		}
		seen[k] = true
	}
	if !seen["k1"] {
		t.Errorf("k1 did not recover after an hour: saw %v", seen)
	}
}

// N keys give N times the per-key budget, and then every key is at its limit.
func TestKeyPoolGivesNTimesTheBudget(t *testing.T) {
	now := time.Date(2030, 1, 1, 0, 0, 0, 0, time.UTC)
	const perKey, n = 2, 3
	p := NewKeyPool([]string{"k1", "k2", "k3"}, perKey)
	p.now = func() time.Time { return now }

	for i := 0; i < perKey*n; i++ {
		if _, err := p.Next(); err != nil {
			t.Fatalf("request %d of %d within budget failed: %v", i+1, perKey*n, err)
		}
	}
	if _, err := p.Next(); !errors.Is(err, ErrAllKeysAtLimit) {
		t.Errorf("past the %d-request budget: err = %v, want ErrAllKeysAtLimit", perKey*n, err)
	}
	for _, s := range p.Stats() {
		if s.Used != perKey || s.Remaining != 0 {
			t.Errorf("key %d used %d remaining %d, want %d/0", s.Index, s.Used, s.Remaining, perKey)
		}
	}
}

func TestParseKeys(t *testing.T) {
	cases := map[string][]string{
		"":                   {},
		"   ":                {},
		"solo":               {"solo"},
		"k1,k2,k3":           {"k1", "k2", "k3"},
		"k1 k2\tk3":          {"k1", "k2", "k3"},
		"k1\nk2\nk3\n":       {"k1", "k2", "k3"},
		" k1 ,, k2 ,\n k3 ,": {"k1", "k2", "k3"},
		"k1,k2,k2":           {"k1", "k2", "k2"}, // dedup is not the parser's job
	}
	for in, want := range cases {
		if got := ParseKeys(in); !reflect.DeepEqual(got, want) {
			t.Errorf("ParseKeys(%q) = %v, want %v", in, got, want)
		}
	}
}

// Nothing about a request varies by key but the api_key value: no per-key
// User-Agent, the same Accept header, the same path. 511 can plainly correlate
// the keys. This is the anti-evasion guarantee as a test.
func TestFetchVariesOnlyTheKey(t *testing.T) {
	_, body := load(t, VehiclePositions)
	type seen struct{ apiKey, userAgent, accept, path string }
	var reqs []seen
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		reqs = append(reqs, seen{r.URL.Query().Get("api_key"), r.Header.Get("User-Agent"), r.Header.Get("Accept"), r.URL.Path})
		w.Write(body)
	}))
	defer srv.Close()

	h := &HTTP{BaseURL: srv.URL, Keys: NewKeyPool([]string{"k1", "k2", "k3"}, 60)}
	for i := 0; i < 3; i++ {
		if _, err := h.Fetch(context.Background(), VehiclePositions); err != nil {
			t.Fatal(err)
		}
	}
	if len(reqs) != 3 {
		t.Fatalf("got %d requests", len(reqs))
	}
	if reqs[0].apiKey != "k1" || reqs[1].apiKey != "k2" || reqs[2].apiKey != "k3" {
		t.Errorf("keys not round-robined in order: %+v", reqs)
	}
	for i, r := range reqs {
		if r.userAgent != reqs[0].userAgent {
			t.Errorf("request %d User-Agent %q differs from %q", i, r.userAgent, reqs[0].userAgent)
		}
		if r.accept != "application/x-google-protobuf" {
			t.Errorf("request %d Accept %q", i, r.accept)
		}
		if r.path != reqs[0].path {
			t.Errorf("request %d path %q differs from %q", i, r.path, reqs[0].path)
		}
	}
}

// When every key is at its limit a fetch fails without a request, carrying the
// feed kind; the poller then keeps the last good copy, as with a 429.
func TestFetchStallsWhenAllKeysAtLimit(t *testing.T) {
	var hits int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { hits++ }))
	defer srv.Close()
	h := &HTTP{BaseURL: srv.URL, Keys: NewKeyPool([]string{"k1"}, 1)}
	if _, err := h.Fetch(context.Background(), TripUpdates); err != nil {
		t.Fatal(err)
	}
	_, err := h.Fetch(context.Background(), TripUpdates)
	if err == nil || !errors.Is(err, ErrAllKeysAtLimit) || !strings.Contains(err.Error(), string(TripUpdates)) {
		t.Errorf("second fetch over budget: %v", err)
	}
	if hits != 1 {
		t.Errorf("made %d upstream requests, want 1 (the over-budget fetch must not call 511)", hits)
	}
}

// Stats identifies keys by index and usage only, never by value.
func TestStatsNeverExposesKeyValues(t *testing.T) {
	p := NewKeyPool([]string{"secret-one", "secret-two"}, 60)
	p.Next()
	v := reflect.ValueOf(p.Stats())
	for i := 0; i < v.Len(); i++ {
		s := v.Index(i).Interface().(KeyStat)
		if s.Index != i {
			t.Errorf("stat %d has index %d", i, s.Index)
		}
	}
	// The KeyStat type carries no string field that could hold a key value.
	st := reflect.TypeOf(KeyStat{})
	for i := 0; i < st.NumField(); i++ {
		if st.Field(i).Type.Kind() == reflect.String {
			t.Errorf("KeyStat.%s is a string; a masked stat must not carry key text", st.Field(i).Name)
		}
	}
}

// A key listed twice is one key: it must not get two hourly budgets.
func TestKeyPoolDropsDuplicateKeys(t *testing.T) {
	p := NewKeyPool([]string{"k1", "k2", "k1", "k3", "k2"}, 2)
	if p.Len() != 3 || p.Duplicates() != 2 {
		t.Fatalf("Len=%d Duplicates=%d, want 3 and 2", p.Len(), p.Duplicates())
	}
	var got []string
	for i := 0; i < 6; i++ {
		k, err := p.Next()
		if err != nil {
			t.Fatal(err)
		}
		got = append(got, k)
	}
	if want := []string{"k1", "k2", "k3", "k1", "k2", "k3"}; !reflect.DeepEqual(got, want) {
		t.Errorf("order = %v, want %v", got, want)
	}
	if _, err := p.Next(); !errors.Is(err, ErrAllKeysAtLimit) {
		t.Errorf("a 7th request got through: three keys at 2 an hour allow 6 (err %v)", err)
	}
}

// Ten refusals in a row retire a key: it leaves the rotation, the callback
// hears once with the key's index (not its value), and the others carry on.
func TestKeyPoolRetiresAKeyAfterRepeatedRefusals(t *testing.T) {
	p := NewKeyPool([]string{"k1", "k2", "k3"}, 0)
	type call struct{ index, status, failures int }
	var calls []call
	p.OnRetire = func(i, s, f int) { calls = append(calls, call{i, s, f}) }

	for i := 0; i < DefaultRetireAfter-1; i++ {
		p.Report("k2", 401)
	}
	if len(calls) != 0 || p.Stats()[1].Retired {
		t.Fatalf("retired after %d refusals, before the threshold", DefaultRetireAfter-1)
	}
	p.Report("k2", 401)
	p.Report("k2", 401) // already retired: no second alert
	if len(calls) != 1 || calls[0] != (call{1, 401, DefaultRetireAfter}) {
		t.Fatalf("OnRetire calls = %+v, want one for index 1, status 401, %d failures", calls, DefaultRetireAfter)
	}
	for i := 0; i < 6; i++ {
		if k, err := p.Next(); err != nil || k == "k2" {
			t.Fatalf("Next = %q, %v: a retired key was handed out", k, err)
		}
	}
	st := p.Stats()[1]
	if !st.Retired || st.Remaining != 0 {
		t.Errorf("stats for the retired key = %+v", st)
	}
}

// A success between refusals starts the count again, and errors that are not
// the key's fault (a 5xx, a network error reported as 0) never count.
func TestKeyPoolOnlyCountsRefusalsInARow(t *testing.T) {
	p := NewKeyPool([]string{"k1"}, 0)
	for i := 0; i < DefaultRetireAfter*3; i++ {
		p.Report("k1", 401)
		if i%5 == 4 {
			p.Report("k1", 200)
		}
		p.Report("k1", 503)
		p.Report("k1", 0)
	}
	if st := p.Stats()[0]; st.Retired {
		t.Errorf("retired without %d refusals in a row: %+v", DefaultRetireAfter, st)
	}
}

// With every key retired nothing is sent, and the error says why.
func TestKeyPoolAllRetired(t *testing.T) {
	p := NewKeyPool([]string{"k1", "k2"}, 60)
	p.RetireAfter = 2
	for _, k := range []string{"k1", "k1", "k2", "k2"} {
		p.Report(k, 403)
	}
	if _, err := p.Next(); !errors.Is(err, ErrNoUsableKeys) {
		t.Errorf("err = %v, want ErrNoUsableKeys", err)
	}
}

// Fetch tells the pool how 511 answered, so a key 511 keeps refusing is retired
// and the feed carries on with the others.
func TestFetchRetiresARefusedKey(t *testing.T) {
	var hits atomic.Int64
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		if r.URL.Query().Get("api_key") == "bad" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.Write([]byte("ok"))
	}))
	defer srv.Close()
	pool := NewKeyPool([]string{"good", "bad"}, 0)
	pool.RetireAfter = 3
	retired := -1
	pool.OnRetire = func(i, _, _ int) { retired = i }
	h := &HTTP{BaseURL: srv.URL, Keys: pool}
	fails := 0
	for i := 0; i < 20; i++ {
		if _, err := h.Fetch(context.Background(), TripUpdates); err != nil {
			fails++
			if strings.Contains(err.Error(), "bad") {
				t.Fatalf("the error names the key: %v", err)
			}
		}
	}
	if retired != 1 || fails != 3 {
		t.Errorf("retired index %d after %d failed fetches, want index 1 after 3", retired, fails)
	}
}

// #154: a 429 means "over the limit for now". The key rests for ten minutes
// and comes back; it never counts toward retirement.
func Test429RestsTheKey(t *testing.T) {
	now := time.Date(2026, 11, 27, 17, 0, 0, 0, time.UTC)
	p := NewKeyPool([]string{"k1", "k2"}, 0)
	p.now = func() time.Time { return now }
	var usable []int
	p.OnChange = func(n int) { usable = append(usable, n) }
	for i := 0; i < DefaultRetireAfter*2; i++ {
		p.Report("k1", 429)
	}
	if p.Usable() != 1 {
		t.Errorf("Usable() = %d while k1 rests", p.Usable())
	}
	for i := 0; i < 4; i++ {
		if k, err := p.Next(); err != nil || k != "k2" {
			t.Fatalf("Next = %q, %v: a resting key was handed out", k, err)
		}
	}
	st := p.Stats()[0]
	if st.Retired || st.RestingUntil == nil || !st.RestingUntil.Equal(now.Add(RestAfter429)) {
		t.Errorf("stats %+v", st)
	}
	now = now.Add(RestAfter429)
	seen := map[string]bool{}
	for i := 0; i < 4; i++ {
		k, _ := p.Next()
		seen[k] = true
	}
	if !seen["k1"] || p.Usable() != 2 || p.Stats()[0].RestingUntil != nil {
		t.Errorf("after ten minutes: handed out %v, usable %d", seen, p.Usable())
	}
	if len(usable) != 2 || usable[0] != 1 || usable[1] != 2 {
		t.Errorf("OnChange calls %v, want [1 2]", usable)
	}
}

func Test401StillRetires(t *testing.T) {
	p := NewKeyPool([]string{"k1", "k2"}, 0)
	var usable []int
	p.OnChange = func(n int) { usable = append(usable, n) }
	for i := 0; i < DefaultRetireAfter; i++ {
		p.Report("k1", 401)
	}
	if !p.Stats()[0].Retired || p.Usable() != 1 || len(usable) != 1 || usable[0] != 1 {
		t.Errorf("stats %+v, usable %d, OnChange %v", p.Stats()[0], p.Usable(), usable)
	}
	// Resting keys still hold a 429 apart from a retirement.
	for i := 0; i < DefaultRetireAfter; i++ {
		p.Report("k2", 403)
	}
	if p.Usable() != 0 || p.Retired() != 2 {
		t.Errorf("usable %d, retired %d", p.Usable(), p.Retired())
	}
	if _, err := p.Next(); !errors.Is(err, ErrNoUsableKeys) {
		t.Errorf("Next with every key retired: %v", err)
	}
}

// With every key resting, nothing is sent until one comes back.
func TestAllKeysResting(t *testing.T) {
	p := NewKeyPool([]string{"k1"}, 60)
	p.Report("k1", 429)
	if _, err := p.Next(); !errors.Is(err, ErrAllKeysAtLimit) {
		t.Errorf("err = %v, want ErrAllKeysAtLimit", err)
	}
	if p.Retired() != 0 {
		t.Error("a resting key counted as retired")
	}
}
