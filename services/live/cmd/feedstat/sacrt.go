package main

import (
	"archive/zip"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"path/filepath"
	"regexp"
	"sort"
	"strings"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"
)

// SacRT's light rail, by route id in its GTFS.
var sacrtLightRail = []struct{ route, name string }{{"507", "Gold"}, {"533", "Blue"}}

func isLightRail(route string) bool {
	for _, l := range sacrtLightRail {
		if l.route == route {
			return true
		}
	}
	return false
}

// Words that would make an alert about light rail when it names no route.
var lightRailWords = regexp.MustCompile(`(?i)light[ -]?rail|\b(gold|blue) line\b`)

// A bus in SacRT's tracker has a four-digit number.
var busNumber = regexp.MustCompile(`^\d{4}$`)

// tripRoutes reads trip id → route id from a GTFS zip.
func tripRoutes(path string) (map[string]string, error) {
	z, err := zip.OpenReader(path)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	defer z.Close()
	f, err := z.Open("trips.txt")
	if err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	defer f.Close()
	r := csv.NewReader(f)
	head, err := r.Read()
	if err != nil {
		return nil, fmt.Errorf("%s: trips.txt: %w", path, err)
	}
	trip, route := -1, -1
	for i, h := range head {
		switch strings.TrimSpace(strings.TrimPrefix(h, "\ufeff")) {
		case "trip_id":
			trip = i
		case "route_id":
			route = i
		}
	}
	if trip < 0 || route < 0 {
		return nil, fmt.Errorf("%s: trips.txt has no trip_id or no route_id", path)
	}
	out := map[string]string{}
	for {
		row, err := r.Read()
		if errors.Is(err, io.EOF) {
			return out, nil
		}
		if err != nil {
			return nil, fmt.Errorf("%s: trips.txt: %w", path, err)
		}
		out[strings.TrimSpace(row[trip])] = strings.TrimSpace(row[route])
	}
}

type set map[string]bool

// tally is a set of ids over the whole recording, and the most in one poll.
type tally struct {
	seen set
	most int
}

func (t *tally) add(poll set) {
	if t.seen == nil {
		t.seen = set{}
	}
	for id := range poll {
		t.seen[id] = true
	}
	t.most = max(t.most, len(poll))
}

func (t *tally) String() string { return fmt.Sprintf("%d | %d", len(t.seen), t.most) }

// measureSacRT says what a recording of SacRT's feeds (scripts/record-sacrt.sh)
// holds of light rail. A trip's route is the one it names, else its trip id's
// in the GTFS recorded with it; a trip with neither is counted apart, since it
// could be either. want is how many polls a whole recording has: with fewer
// than nine in ten of them read, finding no light rail proves nothing.
func measureSacRT(dir, gtfsPath string, want int) (string, error) {
	fs, err := frames(dir)
	if err != nil {
		return "", err
	}
	routes, err := tripRoutes(gtfsPath)
	if err != nil {
		return "", err
	}
	routeOf := func(t *gtfs.TripDescriptor) string {
		if r := t.GetRouteId(); r != "" {
			return r
		}
		return routes[t.GetTripId()]
	}

	const vehicles, trips, alerts = "vehiclepositions", "tripupdates", "servicealerts"
	read := map[string]int{}
	var unread []string
	tallies := map[string]*tally{}
	count := func(key string, poll set) {
		if tallies[key] == nil {
			tallies[key] = &tally{}
		}
		tallies[key].add(poll)
	}
	type notice struct {
		text      string
		lightRail bool
	}
	notices := map[string]notice{}
	odd := set{} // vehicles without a bus's number

	for _, f := range fs {
		for _, name := range []string{vehicles, trips, alerts} {
			m, _, err := readFeed(filepath.Join(f, name+".pb"))
			if err != nil {
				// Missing (the request failed) or not a feed: the recorder's log says which.
				unread = append(unread, filepath.Base(f)+" "+name)
				continue
			}
			read[name]++
			poll := map[string]set{}
			put := func(key, id string) {
				if poll[key] == nil {
					poll[key] = set{}
				}
				poll[key][id] = true
			}
			for _, e := range m.Entity {
				if v := e.GetVehicle(); v != nil {
					id := v.GetVehicle().GetId()
					if id == "" {
						id = v.GetVehicle().GetLabel()
					}
					if id == "" {
						id = "entity " + e.GetId()
					}
					if !busNumber.MatchString(id) {
						odd[id] = true
					}
					put("v", id)
					if t := v.GetTrip(); t != nil {
						r := routeOf(t)
						put("v trip", id)
						if r == "" {
							put("v unknown", id)
						}
						if isLightRail(r) {
							put("v "+r, id)
							if v.Position != nil {
								put("v at "+r, id)
							}
						}
					}
				}
				if tu := e.GetTripUpdate(); tu != nil {
					id, r := tu.GetTrip().GetTripId(), routeOf(tu.GetTrip())
					if id == "" {
						id = e.GetId()
					}
					put("t", id)
					if r == "" {
						put("t unknown", id)
					}
					if isLightRail(r) {
						put("t "+r, id)
						if len(tu.StopTimeUpdate) > 0 {
							put("t times "+r, id)
						}
					}
				}
				if a := e.GetAlert(); a != nil {
					text := strings.Join(strings.Fields(english(a.HeaderText)+" — "+english(a.DescriptionText)), " ")
					n := notice{text: text, lightRail: lightRailWords.MatchString(text)}
					for _, s := range a.InformedEntity {
						r := s.GetRouteId()
						if r == "" {
							r = routeOf(s.GetTrip())
						}
						n.lightRail = n.lightRail || isLightRail(r)
					}
					notices[text] = notice{text, n.lightRail || notices[text].lightRail}
				}
			}
			for k, s := range poll {
				count(k, s)
			}
		}
	}

	row := func(key string) string {
		if tallies[key] == nil {
			return "0 | 0"
		}
		return tallies[key].String()
	}
	anyLine := func(prefix string) bool {
		for _, l := range sacrtLightRail {
			if tallies[prefix+l.route] != nil {
				return true
			}
		}
		return false
	}

	var b strings.Builder
	fmt.Fprintf(&b, "## SacRT: %d polls, %s to %s\n\n", len(fs), filepath.Base(fs[0]), filepath.Base(fs[len(fs)-1]))
	fmt.Fprintf(&b, "Read: vehicles %d, trips %d, alerts %d of %d polls.\n\n", read[vehicles], read[trips], read[alerts], len(fs))
	if len(unread) > 0 {
		fmt.Fprintf(&b, "Not read (polls.tsv has each answer): %s.\n\n", strings.Join(unread, ", "))
	}
	switch {
	case tallies["v trip"] == nil && tallies["t"] == nil:
		b.WriteString("**No vehicle was on a trip and no trip was updated, buses included.** That is an outage or the wrong hour, not an answer about light rail: record again.\n\n")
	case anyLine("v ") || anyLine("t "):
		b.WriteString("**Light rail is in the feeds.**\n\n")
	case min(read[vehicles], read[trips])*10 < want*9:
		fmt.Fprintf(&b, "**No light rail was seen, but too little was read to say there is none** (%d polls make a whole recording): record again.\n\n", want)
	case tallies["v unknown"] != nil || tallies["t unknown"] != nil:
		b.WriteString("**No trip is known to be light rail, but some trips' routes couldn't be told.** Look at those before deciding.\n\n")
	default:
		b.WriteString("**No trip in the feeds was light rail.** Buses were there.\n\n")
	}
	b.WriteString("| | In the whole recording | Most in one poll |\n| --- | --- | --- |\n")
	fmt.Fprintf(&b, "| Vehicles | %s |\n| Vehicles on a trip | %s |\n", row("v"), row("v trip"))
	for _, l := range sacrtLightRail {
		fmt.Fprintf(&b, "| Vehicles on a trip of %s (%s) | %s |\n| … with a position | %s |\n", l.route, l.name, row("v "+l.route), row("v at "+l.route))
	}
	fmt.Fprintf(&b, "| Vehicles on a trip whose route isn't known | %s |\n| Trip updates | %s |\n", row("v unknown"), row("t"))
	for _, l := range sacrtLightRail {
		fmt.Fprintf(&b, "| Trip updates of %s (%s) | %s |\n| … with stop times | %s |\n", l.route, l.name, row("t "+l.route), row("t times "+l.route))
	}
	fmt.Fprintf(&b, "| Trip updates whose route isn't known | %s |\n", row("t unknown"))

	if len(odd) > 0 {
		fmt.Fprintf(&b, "\nVehicles without a bus's four-digit number: %s.\n", strings.Join(sorted(odd), ", "))
	}
	fmt.Fprintf(&b, "\n### Alerts: %d\n\n", len(notices))
	texts := set{}
	for t := range notices {
		texts[t] = true
	}
	for _, t := range sorted(texts) {
		mark := ""
		if notices[t].lightRail {
			mark = "**Light rail:** "
		}
		fmt.Fprintf(&b, "- %s%s\n", mark, t)
	}
	return b.String(), nil
}

// english is a text's English, else its first translation.
func english(t *gtfs.TranslatedString) string {
	for _, tr := range t.GetTranslation() {
		if strings.HasPrefix(tr.GetLanguage(), "en") {
			return tr.GetText()
		}
	}
	if tr := t.GetTranslation(); len(tr) > 0 {
		return tr[0].GetText()
	}
	return ""
}

func sorted(s set) []string {
	out := make([]string, 0, len(s))
	for k := range s {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}
