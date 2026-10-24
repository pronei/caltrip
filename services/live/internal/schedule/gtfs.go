package schedule

import (
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// FromGTFS builds the compact schedule from an unzipped Caltrain GTFS feed.
// packages/data owns the canonical generator; this one exists so the service
// and its tests can run against the real published schedule before (or
// without) that package, and so the two can be diffed.
func FromGTFS(fsys fs.FS) (*File, error) {
	f := &File{Source: "511 GTFS operator_id=CT"}

	if rows, err := readCSV(fsys, "feed_info.txt"); err == nil && len(rows) > 0 {
		f.FeedVersion = rows[0]["feed_version"]
	}
	if rows, err := readCSV(fsys, "agency.txt"); err == nil && len(rows) > 0 {
		f.Timezone = rows[0]["agency_timezone"]
	}

	zoneNames := map[string]int{}
	if rows, err := readCSV(fsys, "farezone_attributes.txt"); err == nil {
		re := regexp.MustCompile(`^Zone (\d+)`)
		for _, r := range rows {
			if m := re.FindStringSubmatch(r["zone_name"]); m != nil {
				zoneNames[r["zone_id"]], _ = strconv.Atoi(m[1])
			}
		}
	}

	stops, err := readCSV(fsys, "stops.txt")
	if err != nil {
		return nil, err
	}
	parentOf := map[string]string{}
	stationIdx := map[string]int{}
	for _, r := range stops {
		if r["location_type"] == "1" {
			lat, _ := strconv.ParseFloat(r["stop_lat"], 64)
			lon, _ := strconv.ParseFloat(r["stop_lon"], 64)
			name := strings.TrimSpace(strings.TrimSuffix(r["stop_name"], " Caltrain Station"))
			stationIdx[r["stop_id"]] = len(f.Stations)
			f.Stations = append(f.Stations, Station{ID: r["stop_id"], Name: name, Short: name, Lat: lat, Lon: lon})
		}
	}
	for _, r := range stops {
		if r["location_type"] != "0" && r["location_type"] != "" {
			continue
		}
		p := r["parent_station"]
		i, ok := stationIdx[p]
		if !ok {
			continue
		}
		parentOf[r["stop_id"]] = p
		st := &f.Stations[i]
		st.Platforms = append(st.Platforms, r["stop_id"])
		if z := zoneNames[r["zone_id"]]; z > st.Zone {
			st.Zone = z
		}
	}

	routeRows, err := readCSV(fsys, "routes.txt")
	if err != nil {
		return nil, err
	}
	routes := map[string]string{}
	for _, r := range routeRows {
		routes[r["route_id"]] = serviceKind(r["route_id"])
	}

	trips, err := readCSV(fsys, "trips.txt")
	if err != nil {
		return nil, err
	}
	type tripRow struct{ route, service, number, dir string }
	tripInfo := map[string]tripRow{}
	for _, r := range trips {
		n := r["trip_short_name"]
		if n == "" {
			n = r["trip_id"]
		}
		dir := "nb"
		if r["direction_id"] == "1" {
			dir = "sb"
		}
		tripInfo[r["trip_id"]] = tripRow{route: r["route_id"], service: r["service_id"], number: n, dir: dir}
	}

	type stRow struct {
		seq      int
		station  string
		arr, dep string
	}
	stopTimes := map[string][]stRow{}
	rows, err := readCSV(fsys, "stop_times.txt")
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		seq, _ := strconv.Atoi(r["stop_sequence"])
		station, ok := parentOf[r["stop_id"]]
		if !ok {
			return nil, fmt.Errorf("stop_times: stop %s has no parent station", r["stop_id"])
		}
		stopTimes[r["trip_id"]] = append(stopTimes[r["trip_id"]], stRow{seq, station, hhmm(r["arrival_time"]), hhmm(r["departure_time"])})
	}

	expressStations := map[string]bool{}
	tripIDs := make([]string, 0, len(tripInfo))
	for id := range tripInfo {
		tripIDs = append(tripIDs, id)
	}
	sort.Slice(tripIDs, func(i, j int) bool { return trainLess(tripInfo[tripIDs[i]].number, tripInfo[tripIDs[j]].number) })
	for _, id := range tripIDs {
		ti := tripInfo[id]
		sts := stopTimes[id]
		sort.Slice(sts, func(i, j int) bool { return sts[i].seq < sts[j].seq })
		t := Train{Number: ti.number, TripID: id, ServiceID: ti.service, Route: ti.route, Service: routes[ti.route], Direction: ti.dir}
		for _, s := range sts {
			stop := Stop{StationID: s.station, Departs: s.dep}
			if s.arr != s.dep {
				stop.Arrives = s.arr
			}
			t.Stops = append(t.Stops, stop)
			if t.Service == "express" {
				expressStations[s.station] = true
			}
		}
		f.Trains = append(f.Trains, t)
	}
	for i := range f.Stations {
		f.Stations[i].Express = expressStations[f.Stations[i].ID]
	}

	services := map[string]*Service{}
	if rows, err := readCSV(fsys, "calendar.txt"); err == nil {
		days := []string{"monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"}
		for _, r := range rows {
			sv := &Service{ID: r["service_id"], Start: r["start_date"], End: r["end_date"]}
			for i, d := range days {
				sv.Days[i] = r[d] == "1"
			}
			services[sv.ID] = sv
		}
	}
	if rows, err := readCSV(fsys, "calendar_dates.txt"); err == nil {
		for _, r := range rows {
			sv, ok := services[r["service_id"]]
			if !ok {
				sv = &Service{ID: r["service_id"], Start: r["date"], End: r["date"]}
				services[sv.ID] = sv
			}
			if r["exception_type"] == "1" {
				sv.Added = append(sv.Added, r["date"])
			} else {
				sv.Removed = append(sv.Removed, r["date"])
			}
		}
	}
	for _, sv := range services {
		sort.Strings(sv.Added)
		sort.Strings(sv.Removed)
		f.Services = append(f.Services, *sv)
	}
	sort.Slice(f.Services, func(i, j int) bool { return f.Services[i].ID < f.Services[j].ID })
	if len(f.Services) == 0 {
		return nil, errors.New("GTFS has neither calendar.txt nor calendar_dates.txt")
	}
	return f, nil
}

func serviceKind(routeID string) string {
	switch strings.ToLower(routeID) {
	case "express":
		return "express"
	case "limited":
		return "limited"
	case "local weekend":
		return "weekend"
	case "south county":
		return "south-county"
	default:
		return "local"
	}
}

// hhmm trims GTFS "H:MM:SS" to "HH:MM", keeping hours past 24.
func hhmm(v string) string {
	parts := strings.Split(strings.TrimSpace(v), ":")
	if len(parts) < 2 {
		return v
	}
	h, _ := strconv.Atoi(parts[0])
	return fmt.Sprintf("%02d:%s", h, parts[1])
}

func trainLess(a, b string) bool {
	ai, errA := strconv.Atoi(a)
	bi, errB := strconv.Atoi(b)
	if errA == nil && errB == nil {
		return ai < bi
	}
	return a < b
}

func readCSV(fsys fs.FS, name string) ([]map[string]string, error) {
	fh, err := fsys.Open(name)
	if err != nil {
		return nil, err
	}
	defer fh.Close()
	r := csv.NewReader(fh)
	r.FieldsPerRecord = -1
	header, err := r.Read()
	if err != nil {
		return nil, fmt.Errorf("%s: %w", name, err)
	}
	if len(header) > 0 {
		header[0] = strings.TrimPrefix(header[0], "\uFEFF")
	}
	var out []map[string]string
	for {
		rec, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("%s: %w", name, err)
		}
		row := make(map[string]string, len(header))
		for i, h := range header {
			if i < len(rec) {
				row[strings.TrimSpace(h)] = strings.TrimSpace(rec[i])
			}
		}
		out = append(out, row)
	}
	return out, nil
}
