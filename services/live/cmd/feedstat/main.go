// Command feedstat measures a recording of every feed (scripts/record.sh with
// FEEDS=all) against the network file, trims its regional frames to the
// systems the map draws, and writes BART's stop crosswalk.
//
//	go run ./cmd/feedstat measure <dir> --network <network.json> [--bart-stops <csv>]
//	go run ./cmd/feedstat trim <dir> --network <network.json>
//	go run ./cmd/feedstat bart-stops <stops.txt> [--version <feed_version>] > internal/netdata/bart-stops.csv
//
// measure prints Markdown: the regional responses' sizes, which systems'
// trips carry positions or predictions, how fresh Caltrain's entries in the
// regional feed are against its own, and the share of ids the network file
// knows. Nothing here makes a request.
package main

import (
	"encoding/csv"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strings"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"
	"google.golang.org/protobuf/proto"
)

func main() {
	if err := run(os.Args[1:], os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "feedstat:", err)
		os.Exit(1)
	}
}

func run(args []string, out io.Writer) error {
	if len(args) < 2 {
		return errors.New("usage: feedstat measure|trim <dir> --network <network.json>, or feedstat bart-stops <stops.txt>")
	}
	cmd, target := args[0], args[1]
	fs := flag.NewFlagSet(cmd, flag.ContinueOnError)
	networkPath := fs.String("network", "", "packages/data/generated/network.json")
	bartPath := fs.String("bart-stops", "", "BART stop_id → stop_code crosswalk (CSV)")
	version := fs.String("version", "", "BART's GTFS feed_version, for the header")
	if err := fs.Parse(args[2:]); err != nil {
		return err
	}
	switch cmd {
	case "bart-stops":
		f, err := os.Open(target)
		if err != nil {
			return err
		}
		defer f.Close()
		return bartStops(f, out, *version)
	case "measure", "trim":
	default:
		return fmt.Errorf("unknown command %q", cmd)
	}
	if *networkPath == "" {
		return errors.New("--network is required")
	}
	n, err := loadNetwork(*networkPath)
	if err != nil {
		return err
	}
	if cmd == "trim" {
		return trim(target, n)
	}
	var codes map[string]string
	if *bartPath != "" {
		if codes, err = readBARTStops(*bartPath); err != nil {
			return err
		}
	}
	s, err := measure(target, n, codes)
	if err != nil {
		return err
	}
	_, err = io.WriteString(out, s)
	return err
}

// network is the part of network.json feedstat needs.
type network struct {
	systems []string            // in the file's order
	routes  map[string]string   // route id → system
	ops     map[string]string   // operator → system
	stops   map[string]string   // stop id → system (first in file order)
	inSys   map[string]sysStops // system → its stop ids
}

type sysStops map[string]bool

func loadNetwork(path string) (*network, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var f struct {
		Systems []struct {
			ID        string   `json:"id"`
			Operators []string `json:"operators"`
			Lines     []struct {
				RouteIDs []string `json:"routeIds"`
			} `json:"lines"`
			Stations []struct {
				StopIDs []string `json:"stopIds"`
			} `json:"stations"`
		} `json:"systems"`
	}
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	n := &network{routes: map[string]string{}, ops: map[string]string{}, stops: map[string]string{}, inSys: map[string]sysStops{}}
	for _, s := range f.Systems {
		n.systems = append(n.systems, s.ID)
		n.inSys[s.ID] = sysStops{}
		for _, op := range s.Operators {
			n.ops[op] = s.ID
		}
		for _, l := range s.Lines {
			for _, r := range l.RouteIDs {
				n.routes[r] = s.ID
			}
		}
		for _, st := range s.Stations {
			for _, id := range st.StopIDs {
				n.inSys[s.ID][id] = true
				if _, ok := n.stops[id]; !ok {
					n.stops[id] = s.ID
				}
			}
		}
	}
	return n, nil
}

// prefix is the operator in front of "XX:…", or "".
func prefix(id string) string {
	if op, _, ok := strings.Cut(id, ":"); ok {
		return op
	}
	return ""
}

// system names the drawn system an entity's route is on ("" for none), and
// the operator it belongs to whether drawn or not. A route id written without
// its operator is tried with the trip's or the entity's.
func (n *network) system(route, trip, entity string) (sys, op string) {
	if s, ok := n.routes[route]; ok {
		return s, prefix(route)
	}
	for _, p := range []string{prefix(route), prefix(trip), prefix(entity)} {
		if p == "" {
			continue
		}
		if s, ok := n.routes[p+":"+route]; ok {
			return s, p
		}
		if op == "" {
			op = p
		}
	}
	return "", op
}

type entityInfo struct {
	route, trip string
	stops       []string
	stamp       uint64 // the entity's own timestamp, 0 if none
}

func info(e *gtfs.FeedEntity) entityInfo {
	if tu := e.GetTripUpdate(); tu != nil {
		i := entityInfo{route: tu.GetTrip().GetRouteId(), trip: tu.GetTrip().GetTripId(), stamp: tu.GetTimestamp()}
		for _, s := range tu.GetStopTimeUpdate() {
			i.stops = append(i.stops, s.GetStopId())
		}
		return i
	}
	if v := e.GetVehicle(); v != nil {
		i := entityInfo{route: v.GetTrip().GetRouteId(), trip: v.GetTrip().GetTripId(), stamp: v.GetTimestamp()}
		if v.GetStopId() != "" {
			i.stops = []string{v.GetStopId()}
		}
		return i
	}
	return entityInfo{}
}

func frames(dir string) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var out []string
	for _, e := range entries {
		if e.IsDir() {
			out = append(out, filepath.Join(dir, e.Name()))
		}
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("no recorded polls in %s", dir)
	}
	sort.Strings(out)
	return out, nil
}

func readFeed(path string) (*gtfs.FeedMessage, int, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, 0, err
	}
	var m gtfs.FeedMessage
	if err := proto.Unmarshal(b, &m); err != nil {
		return nil, len(b), fmt.Errorf("%s: %w", path, err)
	}
	return &m, len(b), nil
}

// trim rewrites every regional-*.pb in dir, keeping only entities whose route
// is on a line of the network. A position without a route takes its trip's
// from the same poll's trip updates.
func trim(dir string, n *network) error {
	fs, err := frames(dir)
	if err != nil {
		return err
	}
	for _, f := range fs {
		tripRoute := map[string]string{}
		if m, _, err := readFeed(filepath.Join(f, "regional-tripupdates.pb")); err == nil {
			for _, e := range m.Entity {
				if tu := e.GetTripUpdate(); tu != nil {
					tripRoute[tu.GetTrip().GetTripId()] = tu.GetTrip().GetRouteId()
				}
			}
		}
		for _, name := range []string{"regional-tripupdates.pb", "regional-vehiclepositions.pb"} {
			path := filepath.Join(f, name)
			m, _, err := readFeed(path)
			if errors.Is(err, os.ErrNotExist) {
				continue
			}
			if err != nil {
				return err
			}
			kept := m.Entity[:0]
			for _, e := range m.Entity {
				i := info(e)
				if i.route == "" {
					i.route = tripRoute[i.trip]
				}
				if s, _ := n.system(i.route, i.trip, e.GetId()); s != "" {
					kept = append(kept, e)
				}
			}
			m.Entity = kept
			b, err := proto.Marshal(m)
			if err != nil {
				return err
			}
			if err := os.WriteFile(path, b, 0o644); err != nil {
				return err
			}
		}
	}
	return nil
}

type sizes struct{ bytes, entities []int }

type count struct{ hit, all int }

func (c count) String() string {
	if c.all == 0 {
		return "–"
	}
	return fmt.Sprintf("%.1f%% (%d of %d)", 100*float64(c.hit)/float64(c.all), c.hit, c.all)
}

// measure reports on every poll in dir. codes is BART's stop_id → stop_code
// crosswalk, or nil.
func measure(dir string, n *network, codes map[string]string) (string, error) {
	fs, err := frames(dir)
	if err != nil {
		return "", err
	}
	size := map[string]*sizes{}
	positions := map[string]int{}   // system → most trips with a position in one poll
	predictions := map[string]int{} // system → most trips with predictions in one poll
	routeShare := map[string]*count{}
	stopShare := map[string]*count{}
	var fresh []float64 // seconds, regional minus Caltrain's own
	bart := map[string]*count{"as written or BA:+id": {}, "id before its first - or _": {}, "through BART's stop_code": {}}
	bartTrips := 0
	for _, f := range fs {
		for _, name := range []string{"regional-tripupdates", "regional-vehiclepositions"} {
			m, nb, err := readFeed(filepath.Join(f, name+".pb"))
			if errors.Is(err, os.ErrNotExist) {
				continue
			}
			if err != nil {
				return "", err
			}
			if size[name] == nil {
				size[name] = &sizes{}
			}
			size[name].bytes = append(size[name].bytes, nb)
			size[name].entities = append(size[name].entities, len(m.Entity))
			trips := map[string]map[string]bool{}
			for _, e := range m.Entity {
				i := info(e)
				sys, op := n.system(i.route, i.trip, e.GetId())
				opSys := n.ops[op]
				if opSys == "" {
					opSys = sys
				}
				if opSys != "" {
					if routeShare[opSys] == nil {
						routeShare[opSys] = &count{}
					}
					routeShare[opSys].all++
					if sys != "" {
						routeShare[opSys].hit++
					}
				}
				if sys == "" {
					continue
				}
				if trips[sys] == nil {
					trips[sys] = map[string]bool{}
				}
				trips[sys][i.trip] = true
				if stopShare[sys] == nil {
					stopShare[sys] = &count{}
				}
				for _, s := range i.stops {
					stopShare[sys].all++
					if n.inSys[sys][s] || n.inSys[sys][strings.TrimPrefix(s, op+":")] {
						stopShare[sys].hit++
					}
				}
			}
			for sys, t := range trips {
				dst := predictions
				if name == "regional-vehiclepositions" {
					dst = positions
				}
				dst[sys] = max(dst[sys], len(t))
			}
		}
		fresh = append(fresh, caltrainFreshness(f, "tripupdates", n)...)
		fresh = append(fresh, caltrainFreshness(f, "vehiclepositions", n)...)
		if m, _, err := readFeed(filepath.Join(f, "bart-tripupdates.pb")); err == nil {
			t := 0
			for _, e := range m.Entity {
				tu := e.GetTripUpdate()
				if tu == nil {
					continue
				}
				t++
				for _, s := range tu.GetStopTimeUpdate() {
					id := s.GetStopId()
					c := bart["as written or BA:+id"]
					c.all++
					if n.inSys["bart"][id] || n.inSys["bart"]["BA:"+id] {
						c.hit++
					}
					c = bart["id before its first - or _"]
					c.all++
					base, _, _ := strings.Cut(strings.SplitN(id, "_", 2)[0], "-")
					if n.inSys["bart"][base] || n.inSys["bart"]["BA:"+base] {
						c.hit++
					}
					c = bart["through BART's stop_code"]
					c.all++
					if code, ok := codes[id]; ok && n.inSys["bart"][code] {
						c.hit++
					}
				}
			}
			bartTrips = max(bartTrips, t)
		}
	}

	var b strings.Builder
	fmt.Fprintf(&b, "## Recording: %d polls, %s to %s\n\n", len(fs), filepath.Base(fs[0]), filepath.Base(fs[len(fs)-1]))
	b.WriteString("### Regional responses (untrimmed)\n\n| Feed | Bytes min | median | max | Entities min | median | max |\n| --- | --- | --- | --- | --- | --- | --- |\n")
	for _, name := range []string{"regional-tripupdates", "regional-vehiclepositions"} {
		s := size[name]
		if s == nil {
			fmt.Fprintf(&b, "| %s | – | – | – | – | – | – |\n", name)
			continue
		}
		bmin, bmed, bmax := spread(s.bytes)
		emin, emed, emax := spread(s.entities)
		fmt.Fprintf(&b, "| %s | %d | %d | %d | %d | %d | %d |\n", name, bmin, bmed, bmax, emin, emed, emax)
	}
	b.WriteString("\n### Trips per system (most in one poll)\n\n| System | Trips with positions | Trips with predictions |\n| --- | --- | --- |\n")
	for _, sys := range n.systems {
		fmt.Fprintf(&b, "| %s | %d | %d |\n", sys, positions[sys], predictions[sys])
	}
	fmt.Fprintf(&b, "\nBART's own feed: at most %d trips with predictions in one poll.\n", bartTrips)
	b.WriteString("\n### Ids the network file knows (regional feed, every poll)\n\n| System | Entities of its operators on a drawn line | Stop ids found, on drawn lines |\n| --- | --- | --- |\n")
	for _, sys := range n.systems {
		r, s := count{}, count{}
		if routeShare[sys] != nil {
			r = *routeShare[sys]
		}
		if stopShare[sys] != nil {
			s = *stopShare[sys]
		}
		fmt.Fprintf(&b, "| %s | %s | %s |\n", sys, r, s)
	}
	b.WriteString("\nThe first column counts buses and other routes the map doesn't draw against the operator; only the stop share says whether the file's ids are right.\n")
	b.WriteString("\n### BART's own feed: stop ids found\n\n| Matched | Share |\n| --- | --- |\n")
	for _, k := range []string{"as written or BA:+id", "id before its first - or _", "through BART's stop_code"} {
		if k == "through BART's stop_code" && codes == nil {
			fmt.Fprintf(&b, "| %s | (no --bart-stops) |\n", k)
			continue
		}
		fmt.Fprintf(&b, "| %s | %s |\n", k, *bart[k])
	}
	b.WriteString("\n### Caltrain in the regional feed against its own\n\n")
	if len(fresh) == 0 {
		b.WriteString("No train was in both.\n")
	} else {
		sort.Float64s(fresh)
		fmt.Fprintf(&b, "Regional timestamp minus Caltrain's own, per train and poll (trip updates and positions): %d pairs, median %.0f s, min %.0f s, max %.0f s.\n",
			len(fresh), median(fresh), fresh[0], fresh[len(fresh)-1])
	}
	return b.String(), nil
}

// caltrainFreshness pairs each Caltrain trip in the CT feed of kind with the
// same trip in the regional one and returns regional minus CT, in seconds,
// using each entity's own timestamp, else its feed's header.
func caltrainFreshness(frame, kind string, n *network) []float64 {
	ct, _, err := readFeed(filepath.Join(frame, kind+".pb"))
	if err != nil {
		return nil
	}
	rg, _, err := readFeed(filepath.Join(frame, "regional-"+kind+".pb"))
	if err != nil {
		return nil
	}
	stamps := func(m *gtfs.FeedMessage, keep func(entityInfo, string) bool) map[string]uint64 {
		out := map[string]uint64{}
		for _, e := range m.Entity {
			i := info(e)
			if i.trip == "" || !keep(i, e.GetId()) {
				continue
			}
			ts := i.stamp
			if ts == 0 {
				ts = m.GetHeader().GetTimestamp()
			}
			_, id, ok := strings.Cut(i.trip, ":")
			if !ok {
				id = i.trip
			}
			out[id] = ts
		}
		return out
	}
	own := stamps(ct, func(entityInfo, string) bool { return true })
	regional := stamps(rg, func(i entityInfo, id string) bool {
		s, _ := n.system(i.route, i.trip, id)
		return s == "caltrain"
	})
	var out []float64
	for id, r := range regional {
		if c, ok := own[id]; ok {
			out = append(out, float64(int64(r)-int64(c)))
		}
	}
	return out
}

func spread(v []int) (lo, med, hi int) {
	s := append([]int(nil), v...)
	sort.Ints(s)
	return s[0], s[len(s)/2], s[len(s)-1]
}

func median(s []float64) float64 {
	if len(s)%2 == 1 {
		return s[len(s)/2]
	}
	return math.Round((s[len(s)/2-1] + s[len(s)/2]) / 2)
}

// bartStops writes BART's platform stop_id → stop_code (the regional feed's id
// for the same platform) from BART's GTFS stops.txt. Parents, entrances and
// rows without a code are left out.
func bartStops(in io.Reader, out io.Writer, version string) error {
	r := csv.NewReader(in)
	head, err := r.Read()
	if err != nil {
		return err
	}
	col := map[string]int{}
	for i, h := range head {
		col[strings.TrimPrefix(h, "\ufeff")] = i
	}
	for _, c := range []string{"stop_id", "stop_code"} {
		if _, ok := col[c]; !ok {
			return fmt.Errorf("stops.txt has no %s column", c)
		}
	}
	type row struct{ id, code string }
	var rows []row
	for {
		rec, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}
		if lt, ok := col["location_type"]; ok && rec[lt] != "" && rec[lt] != "0" {
			continue
		}
		if id, code := rec[col["stop_id"]], rec[col["stop_code"]]; id != "" && code != "" {
			rows = append(rows, row{id, code})
		}
	}
	sort.Slice(rows, func(i, j int) bool { return rows[i].id < rows[j].id })
	if version != "" {
		version = ", feed_version " + version
	}
	fmt.Fprintf(out, "# BART platform stop_id → stop_code (the regional feed's id), from BART's GTFS stops.txt%s.\n", version)
	fmt.Fprintln(out, "# Regenerate: go run ./cmd/feedstat bart-stops stops.txt --version <feed_version> > internal/netdata/bart-stops.csv")
	fmt.Fprintln(out, "stop_id,stop_code")
	for _, r := range rows {
		fmt.Fprintf(out, "%s,%s\n", r.id, r.code)
	}
	return nil
}

func readBARTStops(path string) (map[string]string, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	out := map[string]string{}
	for _, line := range strings.Split(string(b), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") || line == "stop_id,stop_code" {
			continue
		}
		if id, code, ok := strings.Cut(line, ","); ok {
			out[id] = code
		}
	}
	return out, nil
}
