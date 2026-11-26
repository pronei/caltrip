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
// An unknown station or train is a 404 on /now and a one-event stream
// (`not-found`) on /sse, which EventSource clients can read.
//
//	GET /sse/station/{id}   text/event-stream, resumable with Last-Event-ID
//	GET /sse/trip/{train}   text/event-stream, resumable with Last-Event-ID
//	GET /now/station/{id}   JSON snapshot for the first paint
//	GET /now/trip/{train}   JSON snapshot
//	GET /sse/vehicles       text/event-stream of every train's position, for the map
//	GET /now/vehicles       JSON snapshot
//	GET /sse/alerts         text/event-stream of every alert on the line, unfiltered
//	GET /now/alerts         JSON snapshot
//	GET /sse/network        text/event-stream of every system's trains, for the map
//	GET /now/network        JSON snapshot
//	GET /sse/connections/{id}  text/event-stream of the next departures of each system a Caltrain station connects to
//	GET /now/connections/{id}  JSON snapshot
//	GET /healthz            JSON feed freshness; 200 while the process is up, 503 once every 511 key is retired
//
// Without the network file the network and connections routes answer 404
// "network data not loaded".
func Handler(p *Poller, b *sse.Broker, s *schedule.Schedule, allowedOrigins []string) http.Handler {
	mux := http.NewServeMux()
	// Each resolver returns the broker topic, or the reason it doesn't exist.
	type resolver func(*http.Request) (topic, missing string)
	station := func(r *http.Request) (string, string) {
		id := r.PathValue("id")
		if _, ok := s.Station(id); !ok {
			return "", "unknown station " + id
		}
		return "station/" + id, ""
	}
	trip := func(r *http.Request) (string, string) {
		n := r.PathValue("train")
		if _, ok := s.TrainByNumber(n); !ok {
			return "", "unknown train " + n
		}
		return "trip/" + n, ""
	}
	const noNetwork = "network data not loaded"
	network := func(*http.Request) (string, string) {
		if !p.HasNetwork() {
			return "", noNetwork
		}
		return NetworkTopic, ""
	}
	connections := func(r *http.Request) (string, string) {
		if !p.HasNetwork() {
			return "", noNetwork
		}
		id := r.PathValue("id")
		if _, ok := s.Station(id); !ok {
			return "", "unknown station " + id
		}
		return "connections/" + id, ""
	}
	vehicles := func(*http.Request) (string, string) { return VehiclesTopic, "" }
	alerts := func(*http.Request) (string, string) { return AlertsTopic, "" }
	stream := func(resolve resolver) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			t, missing := resolve(r)
			if missing != "" {
				sse.NotFound(w, missing)
				return
			}
			b.Serve(w, r, t)
		}
	}
	now := func(resolve resolver) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			t, missing := resolve(r)
			if missing != "" {
				writeError(w, http.StatusNotFound, missing)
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
	mux.HandleFunc("GET /sse/alerts", stream(alerts))
	mux.HandleFunc("GET /now/alerts", now(alerts))
	mux.HandleFunc("GET /sse/network", stream(network))
	mux.HandleFunc("GET /now/network", now(network))
	mux.HandleFunc("GET /sse/connections/{id}", stream(connections))
	mux.HandleFunc("GET /now/connections/{id}", now(connections))
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		h := p.Health()
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		if h.Status == "down" {
			w.WriteHeader(http.StatusServiceUnavailable)
		}
		json.NewEncoder(w).Encode(h)
	})
	return cors(mux, allowedOrigins)
}

func writeError(w http.ResponseWriter, code int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

// cors allows the web app (another origin in dev and production) to read the
// API. The data is public; "*" is the default. An entry "https://*.example.dev"
// allows every subdomain of example.dev over https (Pages previews).
func cors(next http.Handler, origins []string) http.Handler {
	anyOrigin := len(origins) == 0 || slices.Contains(origins, "*")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if o := r.Header.Get("Origin"); o != "" {
			switch {
			case anyOrigin:
				w.Header().Set("Access-Control-Allow-Origin", "*")
			case originAllowed(origins, strings.TrimRight(o, "/")):
				w.Header().Set("Access-Control-Allow-Origin", o)
				w.Header().Add("Vary", "Origin")
			}
			w.Header().Set("Access-Control-Expose-Headers", "X-Last-Event-ID")
		}
		if r.Method == http.MethodOptions {
			w.Header().Set("Access-Control-Allow-Methods", "GET, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Last-Event-ID, Cache-Control, sentry-trace, baggage")
			w.Header().Set("Access-Control-Max-Age", "86400")
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func originAllowed(allowed []string, origin string) bool {
	for _, a := range allowed {
		a = strings.TrimRight(strings.TrimSpace(a), "/")
		if a == origin {
			return true
		}
		// "https://*.caltrip.pages.dev": one or more labels in front of the suffix, same scheme.
		if scheme, rest, ok := strings.Cut(a, "://*."); ok {
			host, found := strings.CutPrefix(origin, scheme+"://")
			if found && strings.HasSuffix(host, "."+rest) && len(host) > len(rest)+1 && !strings.ContainsAny(host, "/:@") {
				return true
			}
		}
	}
	return false
}
