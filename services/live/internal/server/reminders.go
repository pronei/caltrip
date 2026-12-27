package server

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"io"
	"math"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/pronei/caltrip/services/live/internal/reminders"
)

const (
	maxReminderBody = 4 << 10
	// One address may write this many times a minute.
	writesPerWindow = 10
	writeWindow     = time.Minute
)

// reminderRoutes adds the reminder routes. rs may be nil: push is then off.
// now is the wall clock the writes a minute are counted on.
func reminderRoutes(mux *http.ServeMux, rs *reminders.Service, origins []string, now func() time.Time) {
	// Addresses are counted by a hash whose salt is this process's own, so
	// none is held, and a restart forgets them all.
	salt := make([]byte, 32)
	rand.Read(salt)
	client := func(r *http.Request) string {
		h := hmac.New(sha256.New, salt)
		h.Write([]byte(clientAddr(r)))
		return string(h.Sum(nil))
	}
	limited := func(w http.ResponseWriter, wait time.Duration) {
		w.Header().Set("Retry-After", strconv.Itoa(max(1, int(math.Ceil(wait.Seconds())))))
		writeError(w, http.StatusTooManyRequests, "too-many-requests")
	}
	limit := &writeLimit{now: now, seen: map[string][]time.Time{}}
	mux.HandleFunc("GET /push/key", func(w http.ResponseWriter, _ *http.Request) {
		key, on := rs.PublicKey()
		if !on {
			w.Header().Set("Cache-Control", "no-store")
			writeError(w, http.StatusServiceUnavailable, string(reminders.PushOff))
			return
		}
		w.Header().Set("Cache-Control", "public, max-age=300")
		writeJSON(w, http.StatusOK, map[string]string{"key": key})
	})
	// Writes come only from the web app's own pages, a few a minute each.
	write := func(next http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			o := strings.TrimRight(r.Header.Get("Origin"), "/")
			if o == "" || !allOrigins(origins) && !originAllowed(origins, o) {
				writeError(w, http.StatusForbidden, "origin")
				return
			}
			if wait := limit.take(client(r)); wait > 0 {
				limited(w, wait)
				return
			}
			next(w, r)
		}
	}
	mux.HandleFunc("POST /reminders", write(func(w http.ResponseWriter, r *http.Request) {
		if _, on := rs.PublicKey(); !on {
			writeError(w, http.StatusServiceUnavailable, string(reminders.PushOff))
			return
		}
		if ct, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || ct != "application/json" {
			writeError(w, http.StatusUnsupportedMediaType, "content-type")
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxReminderBody))
		if err != nil {
			if tooLong := (*http.MaxBytesError)(nil); errors.As(err, &tooLong) {
				writeError(w, http.StatusRequestEntityTooLarge, "too-large")
				return
			}
			writeError(w, http.StatusBadRequest, string(reminders.BadRequest))
			return
		}
		var q reminders.Request
		if json.Unmarshal(body, &q) != nil {
			writeError(w, http.StatusBadRequest, string(reminders.BadRequest))
			return
		}
		a, created, err := rs.Put(q, client(r))
		if err != nil {
			var over reminders.Limited
			if errors.As(err, &over) {
				limited(w, over.Wait)
				return
			}
			code := reminders.BadRequest
			errors.As(err, &code)
			writeError(w, code.Status(), string(code))
			return
		}
		status := http.StatusOK
		if created {
			status = http.StatusCreated
		}
		writeJSON(w, status, a)
	}))
	mux.HandleFunc("DELETE /reminders/{id}", write(func(w http.ResponseWriter, r *http.Request) {
		rs.Delete(r.PathValue("id"))
		w.WriteHeader(http.StatusNoContent)
	}))
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

// clientAddr is the rider's address as Fly's proxy gives it (which replaces
// any the client sent), or the connection's. An IPv6 address counts as its /64,
// which one connection has all of.
func clientAddr(r *http.Request) string {
	v := r.Header.Get("Fly-Client-IP")
	if v == "" {
		v, _, _ = net.SplitHostPort(r.RemoteAddr)
	}
	a, err := netip.ParseAddr(v)
	if err != nil {
		return "unknown"
	}
	if a = a.Unmap(); a.Is6() {
		if p, err := a.WithZone("").Prefix(64); err == nil {
			return p.String()
		}
	}
	return a.String()
}

// writeLimit counts each address's writes over the last minute, by its hash,
// held for that minute only and never logged or stored.
type writeLimit struct {
	now func() time.Time

	mu    sync.Mutex
	seen  map[string][]time.Time
	swept time.Time
}

// take counts a write from addr, or says how long until it may write again.
func (l *writeLimit) take(addr string) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	old := func(at time.Time) bool { return now.Sub(at) >= writeWindow }
	if old(l.swept) {
		for a, ts := range l.seen {
			if old(ts[len(ts)-1]) {
				delete(l.seen, a)
			}
		}
		l.swept = now
	}
	ts := l.seen[addr]
	for len(ts) > 0 && old(ts[0]) {
		ts = ts[1:]
	}
	if len(ts) >= writesPerWindow {
		l.seen[addr] = ts
		return ts[0].Add(writeWindow).Sub(now)
	}
	l.seen[addr] = append(ts, now)
	return 0
}
