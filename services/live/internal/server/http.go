package server

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"

	"github.com/pronei/caltrip/services/live/internal/schedule"
	"github.com/pronei/caltrip/services/live/internal/sse"
)

// Handler serves:
//
//	GET /sse/station/{id}   text/event-stream, resumable with Last-Event-ID
//	GET /sse/trip/{train}   text/event-stream, resumable with Last-Event-ID
//	GET /now/station/{id}   JSON snapshot for the first paint
//	GET /now/trip/{train}   JSON snapshot
//	GET /sse/vehicles       text/event-stream of every train's position, for the map
//	GET /now/vehicles       JSON snapshot
//	GET /healthz            JSON feed freshness; 200 while the process is up
func Handler(p *Poller, b *sse.Broker, s *schedule.Schedule, allowedOrigins []string) http.Handler {
	mux := http.NewServeMux()
	station := func(w http.ResponseWriter, r *http.Request) (string, bool) {
		id := r.PathValue("id")
		if _, ok := s.Station(id); !ok {
			writeError(w, http.StatusNotFound, "unknown station "+id)
			return "", false
		}
		return "station/" + id, true
	}
	trip := func(w http.ResponseWriter, r *http.Request) (string, bool) {
		n := r.PathValue("train")
		if _, ok := s.TrainByNumber(n); !ok {
			writeError(w, http.StatusNotFound, "unknown train "+n)
			return "", false
		}
		return "trip/" + n, true
	}
	vehicles := func(http.ResponseWriter, *http.Request) (string, bool) { return VehiclesTopic, true }
	stream := func(resolve func(http.ResponseWriter, *http.Request) (string, bool)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if t, ok := resolve(w, r); ok {
				b.Serve(w, r, t)
			}
		}
	}
	now := func(resolve func(http.ResponseWriter, *http.Request) (string, bool)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			t, ok := resolve(w, r)
			if !ok {
				return
			}
			ev, ok := b.Snapshot(t)
			if !ok {
				writeError(w, http.StatusServiceUnavailable, "no data yet")
				return
			}
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Cache-Control", "no-store")
			// The id lets a client open the stream from exactly this snapshot.
			w.Header().Set("X-Last-Event-ID", ev.ID)
			w.Write(ev.Data)
		}
	}
	mux.HandleFunc("GET /sse/station/{id}", stream(station))
	mux.HandleFunc("GET /sse/trip/{train}", stream(trip))
	mux.HandleFunc("GET /now/station/{id}", now(station))
	mux.HandleFunc("GET /now/trip/{train}", now(trip))
	mux.HandleFunc("GET /sse/vehicles", stream(vehicles))
	mux.HandleFunc("GET /now/vehicles", now(vehicles))
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(p.Health())
	})
	return cors(mux, allowedOrigins)
}

func writeError(w http.ResponseWriter, code int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

// cors allows the web app (another origin in dev and production) to read the
// API. The data is public; "*" is the default.
func cors(next http.Handler, origins []string) http.Handler {
	anyOrigin := len(origins) == 0 || slices.Contains(origins, "*")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if o := r.Header.Get("Origin"); o != "" {
			switch {
			case anyOrigin:
				w.Header().Set("Access-Control-Allow-Origin", "*")
			case slices.Contains(origins, strings.TrimRight(o, "/")):
				w.Header().Set("Access-Control-Allow-Origin", o)
				w.Header().Add("Vary", "Origin")
			}
			w.Header().Set("Access-Control-Expose-Headers", "X-Last-Event-ID")
		}
		if r.Method == http.MethodOptions {
			w.Header().Set("Access-Control-Allow-Methods", "GET, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Last-Event-ID, Cache-Control")
			w.Header().Set("Access-Control-Max-Age", "86400")
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
