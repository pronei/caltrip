package feed

import (
	"errors"
	"strings"
	"sync"
	"time"
)

// ErrAllKeysAtLimit is returned by KeyPool.Next when every authorized key has
// already spent its hourly request budget. The caller treats it like any other
// fetch failure: the feed keeps its last good copy and is marked stale, exactly
// as a 511 429 is handled today, until a key frees up at the top of its hour.
var ErrAllKeysAtLimit = errors.New("all 511 keys at their hourly limit")

// ErrNoUsableKeys is returned by KeyPool.Next when every key has been retired
// for failing (see Report). Nothing is sent until the service is restarted
// with working keys.
var ErrNoUsableKeys = errors.New("every 511 key has been retired after repeated failures")

// DefaultRetireAfter is how many requests in a row 511 must refuse on one key
// (401 or 403) before the pool stops using it.
const DefaultRetireAfter = 10

// RestAfter429 is how long a key 511 answers 429 ("over the limit for now")
// sits out. It comes back on its own; a 429 never counts toward retirement.
// The limiter's history is in memory, so after a restart 511 may still count
// the last hour: resting is how the pool waits that out without retrying.
const RestAfter429 = 10 * time.Minute

// ParseKeys splits a TRANSIT_511_API_KEYS value into keys. Keys may be
// separated by commas, spaces, tabs or newlines; blank fields are ignored.
func ParseKeys(s string) []string {
	return strings.FieldsFunc(s, func(r rune) bool {
		return r == ',' || r == ' ' || r == '\t' || r == '\n' || r == '\r' || r == '\v' || r == '\f'
	})
}

// KeyPool hands out authorized 511 API keys in plain round-robin, each kept
// within its own hourly request limit.
//
// This is authorized multi-key use within each key's granted 60/hr, not
// rate-limit evasion: the owner has told 511 which keys the service uses and
// 511 agreed. So the pool makes an identical request on every key (the caller
// changes only the api_key value — same URL shape, same Accept header, no
// per-key User-Agent), 511 can plainly correlate the keys, and PerHour is a
// hard backstop that never lets a single key exceed its own limit. The way to
// poll faster is more authorized keys or a higher per-key limit from 511, never
// disguised traffic.
type KeyPool struct {
	perHour int

	// RetireAfter is how many refusals in a row (see Report) take a key out of
	// rotation until the process restarts; 0 or less never retires a key.
	RetireAfter int
	// OnRetire, if set, is told once when a key is retired: its index in the
	// configured list (never its value), the last HTTP status and the count.
	OnRetire func(index, status, failures int)
	// OnChange, if set, is told the number of usable keys (neither retired nor
	// resting) whenever it changes: the poller re-fits its intervals to it.
	// It is called from Report and Next, never from Stats or Usable.
	OnChange func(usable int)

	duplicates int

	mu         sync.Mutex
	next       int // round-robin cursor; the next key is next % len(keys)
	keys       []poolKey
	now        func() time.Time
	lastUsable int
}

type poolKey struct {
	value     string
	used      []time.Time // request times within the last hour, oldest first
	failures  int         // refusals in a row (401, 403); a 200 clears it
	retired   bool        // out of rotation until restart
	restUntil time.Time   // after a 429, out of rotation until then
}

func (k *poolKey) resting(now time.Time) bool { return now.Before(k.restUntil) }

// NewKeyPool builds a pool over keys. perHour is each key's hourly request
// limit; 0 or less turns the per-key limiter off. A key listed more than once
// is kept once (its first place in the list): two entries for one key would
// each get a full hourly budget and send that key past its limit.
func NewKeyPool(keys []string, perHour int) *KeyPool {
	p := &KeyPool{perHour: perHour, RetireAfter: DefaultRetireAfter, now: time.Now}
	seen := make(map[string]bool, len(keys))
	for _, k := range keys {
		if seen[k] {
			p.duplicates++
			continue
		}
		seen[k] = true
		p.keys = append(p.keys, poolKey{value: k})
	}
	p.lastUsable = len(p.keys)
	return p
}

// usable counts keys neither retired nor resting. Called with mu held.
func (p *KeyPool) usable(now time.Time) int {
	n := 0
	for i := range p.keys {
		if !p.keys[i].retired && !p.keys[i].resting(now) {
			n++
		}
	}
	return n
}

// Usable is the number of keys neither retired nor resting now.
func (p *KeyPool) Usable() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.usable(p.now())
}

// Retired is the number of keys out of rotation until restart.
func (p *KeyPool) Retired() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	n := 0
	for i := range p.keys {
		if p.keys[i].retired {
			n++
		}
	}
	return n
}

// changed returns the OnChange call to make outside the lock when the usable
// count moved since it was last told. Called with mu held.
func (p *KeyPool) changed(now time.Time) func() {
	n := p.usable(now)
	if n == p.lastUsable {
		return nil
	}
	p.lastUsable = n
	if f := p.OnChange; f != nil {
		return func() { f(n) }
	}
	return nil
}

// Len is the number of distinct keys in the pool.
func (p *KeyPool) Len() int { return len(p.keys) }

// Duplicates is how many repeated entries NewKeyPool dropped.
func (p *KeyPool) Duplicates() int { return p.duplicates }

// Report records how 511 answered a request made with key. A 200 clears the
// key's run of refusals. A 401 or 403 is the key's own fault (not valid, not
// allowed) and counts against it; after RetireAfter of those in a row the key
// leaves the rotation until the process restarts, and OnRetire is called once.
// A 429 rests the key for RestAfter429 and counts toward nothing. Anything
// else (a network error, a 5xx) says nothing about the key and is ignored.
func (p *KeyPool) Report(key string, status int) {
	p.mu.Lock()
	now := p.now()
	var retire func()
	for i := range p.keys {
		k := &p.keys[i]
		if k.value != key {
			continue
		}
		switch status {
		case 200:
			k.failures = 0
		case 429:
			k.restUntil = now.Add(RestAfter429)
		case 401, 403:
			k.failures++
			if p.RetireAfter > 0 && k.failures >= p.RetireAfter && !k.retired {
				k.retired = true
				if p.OnRetire != nil {
					index, failures, f := i, k.failures, p.OnRetire
					retire = func() { f(index, status, failures) }
				}
			}
		}
		break
	}
	change := p.changed(now)
	p.mu.Unlock()
	if retire != nil {
		retire() // outside the lock: the callback may log or send an alert
	}
	if change != nil {
		change()
	}
}

// Next returns the next key with budget this hour in plain round-robin order
// (an incrementing index mod N, no randomization or jitter) and records one
// request against it. A key already at its hourly limit is skipped; when every
// key is at its limit (or resting after a 429) it returns ErrAllKeysAtLimit
// and records nothing. A retired key (see Report) is never returned; with
// every key retired it returns ErrNoUsableKeys.
func (p *KeyPool) Next() (string, error) {
	p.mu.Lock()
	if len(p.keys) == 0 {
		p.mu.Unlock()
		return "", errors.New("no 511 keys configured")
	}
	now := p.now()
	key, err := p.pick(now)
	change := p.changed(now) // a rested key may be back
	p.mu.Unlock()
	if change != nil {
		change()
	}
	return key, err
}

func (p *KeyPool) pick(now time.Time) (string, error) {
	live := 0
	for i := 0; i < len(p.keys); i++ {
		k := &p.keys[p.next%len(p.keys)]
		p.next++
		if k.retired {
			continue
		}
		live++
		if k.resting(now) {
			continue
		}
		k.prune(now)
		if p.perHour <= 0 || len(k.used) < p.perHour {
			k.used = append(k.used, now)
			return k.value, nil
		}
	}
	if live == 0 {
		return "", ErrNoUsableKeys
	}
	return "", ErrAllKeysAtLimit
}

// prune drops request times older than one hour. used is kept oldest-first, so
// the expired entries are always a prefix.
func (k *poolKey) prune(now time.Time) {
	cutoff := now.Add(-time.Hour)
	i := 0
	for i < len(k.used) && !k.used[i].After(cutoff) {
		i++
	}
	if i > 0 {
		k.used = append(k.used[:0], k.used[i:]...)
	}
}

// KeyStat is one key's masked budget line for /healthz. A key is identified
// only by its index in TRANSIT_511_API_KEYS; the value never leaves the pool.
type KeyStat struct {
	Index     int
	Used      int // requests made in the last hour
	Remaining int // requests left this hour (0 when the per-key limiter is off)
	Failures  int // refusals in a row (401, 403)
	Retired   bool
	// RestingUntil is set while the key sits out a 429.
	RestingUntil *time.Time
}

// Stats reports each key's masked hourly usage. It never exposes key values.
func (p *KeyPool) Stats() []KeyStat {
	p.mu.Lock()
	defer p.mu.Unlock()
	now := p.now()
	out := make([]KeyStat, len(p.keys))
	for i := range p.keys {
		p.keys[i].prune(now)
		used := len(p.keys[i].used)
		rem := 0
		if p.perHour > 0 {
			if rem = p.perHour - used; rem < 0 {
				rem = 0
			}
		}
		if p.keys[i].retired {
			rem = 0
		}
		out[i] = KeyStat{Index: i, Used: used, Remaining: rem, Failures: p.keys[i].failures, Retired: p.keys[i].retired}
		if p.keys[i].resting(now) {
			t := p.keys[i].restUntil.UTC()
			out[i].RestingUntil = &t
		}
	}
	return out
}
