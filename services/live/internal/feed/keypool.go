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

	mu   sync.Mutex
	next int // round-robin cursor; the next key is next % len(keys)
	keys []poolKey
	now  func() time.Time
}

type poolKey struct {
	value string
	used  []time.Time // request times within the last hour, oldest first
}

// NewKeyPool builds a pool over keys. perHour is each key's hourly request
// limit; 0 or less turns the per-key limiter off.
func NewKeyPool(keys []string, perHour int) *KeyPool {
	p := &KeyPool{perHour: perHour, now: time.Now}
	for _, k := range keys {
		p.keys = append(p.keys, poolKey{value: k})
	}
	return p
}

// Len is the number of keys in the pool.
func (p *KeyPool) Len() int { return len(p.keys) }

// Next returns the next key with budget this hour in plain round-robin order
// (an incrementing index mod N, no randomization or jitter) and records one
// request against it. A key already at its hourly limit is skipped; when every
// key is at its limit it returns ErrAllKeysAtLimit and records nothing.
func (p *KeyPool) Next() (string, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if len(p.keys) == 0 {
		return "", errors.New("no 511 keys configured")
	}
	now := p.now()
	for i := 0; i < len(p.keys); i++ {
		k := &p.keys[p.next%len(p.keys)]
		p.next++
		k.prune(now)
		if p.perHour <= 0 || len(k.used) < p.perHour {
			k.used = append(k.used, now)
			return k.value, nil
		}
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
		out[i] = KeyStat{Index: i, Used: used, Remaining: rem}
	}
	return out
}
