package main

import (
	"archive/zip"
	"bytes"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"
)

// A timetable written for these tests: one bus trip, one Gold, one Blue.
func writeSacRTZip(t *testing.T, root string) string {
	t.Helper()
	path := filepath.Join(root, "google_transit.zip")
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	z := zip.NewWriter(f)
	w, err := z.Create("trips.txt")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := w.Write([]byte("\ufeffroute_id,service_id,trip_id\n001,1,bus1\n507,1,gold1\n533,1,blue1\n")); err != nil {
		t.Fatal(err)
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	return path
}

func vehicle(id, trip, route string) *gtfs.FeedEntity {
	e := position(id, trip, route, -121.49, 38.58)
	e.Vehicle.Vehicle = &gtfs.VehicleDescriptor{Id: &id}
	if trip == "" {
		e.Vehicle.Trip = nil
	}
	return e
}

func alert(id, text, route string) *gtfs.FeedEntity {
	a := &gtfs.Alert{HeaderText: &gtfs.TranslatedString{Translation: []*gtfs.TranslatedString_Translation{{Text: &text}}}}
	if route != "" {
		a.InformedEntity = []*gtfs.EntitySelector{{RouteId: &route}}
	}
	return &gtfs.FeedEntity{Id: &id, Alert: a}
}

// sacrt writes the polls (file name → body), as a whole recording, and returns what feedstat prints.
func sacrt(t *testing.T, polls ...map[string][]byte) string {
	t.Helper()
	return sacrtOf(t, len(polls), polls...)
}

func sacrtOf(t *testing.T, want int, polls ...map[string][]byte) string {
	t.Helper()
	root := t.TempDir()
	zipPath := writeSacRTZip(t, root)
	dir := filepath.Join(root, "sacrt")
	for i, p := range polls {
		frame := filepath.Join(dir, "20270104T15000"+string(rune('0'+i))+"Z")
		if err := os.MkdirAll(frame, 0o755); err != nil {
			t.Fatal(err)
		}
		for name, b := range p {
			if err := os.WriteFile(filepath.Join(frame, name+".pb"), b, 0o644); err != nil {
				t.Fatal(err)
			}
		}
	}
	var out bytes.Buffer
	if err := run([]string{"sacrt", dir, "--gtfs", zipPath, "--polls", strconv.Itoa(want)}, &out); err != nil {
		t.Fatal(err)
	}
	return out.String()
}

func wants(t *testing.T, got string, lines ...string) {
	t.Helper()
	for _, l := range lines {
		if !strings.Contains(got, l) {
			t.Errorf("missing %q in:\n%s", l, got)
		}
	}
}

func TestSacRTLightRail(t *testing.T) {
	got := sacrt(t,
		map[string][]byte{
			// gold1 names no route: the timetable says it is the Gold line.
			"vehiclepositions": msg(1, vehicle("1506", "bus1", "001"), vehicle("301", "gold1", ""), vehicle("1507", "", "")),
			"tripupdates":      msg(1, tripUpdate("a", "gold1", "", "9", 5), tripUpdate("b", "bus1", "001", "1", 5)),
			"servicealerts":    msg(1, alert("x", "Detour on J Street", "001"), alert("y", "Elevator out", "533"), alert("z", "Light rail single-tracking", "")),
		},
		map[string][]byte{
			"vehiclepositions": msg(2, vehicle("302", "gold1", "507")),
			"tripupdates":      msg(2, tripUpdate("a", "blue1", "533", "9", 5)),
			"servicealerts":    msg(2, alert("x", "Detour on J Street", "001")),
		})
	wants(t, got,
		"**Light rail is in the feeds.**",
		"| Vehicles | 4 | 3 |",
		"| Vehicles on a trip | 3 | 2 |",
		"| Vehicles on a trip of 507 (Gold) | 2 | 1 |\n| … with a position | 2 | 1 |",
		"| Vehicles on a trip of 533 (Blue) | 0 | 0 |",
		"| Trip updates of 507 (Gold) | 1 | 1 |\n| … with stop times | 1 | 1 |",
		"| Trip updates of 533 (Blue) | 1 | 1 |",
		"four-digit number: 301, 302.",
		"### Alerts: 3",
		"- Detour on J Street",
		"- **Light rail:** Elevator out",
		"- **Light rail:** Light rail single-tracking",
	)
}

func TestSacRTBusesOnly(t *testing.T) {
	got := sacrt(t, map[string][]byte{
		"vehiclepositions": msg(1, vehicle("1506", "bus1", "001")),
		"tripupdates":      msg(1),
		"servicealerts":    []byte("<html>"),
	})
	wants(t, got, "**No trip in the feeds was light rail.**", "alerts 0 of 1 polls", "Not read (polls.tsv has each answer): 20270104T150000Z servicealerts.")
}

func TestSacRTUnknownTrip(t *testing.T) {
	got := sacrt(t, map[string][]byte{"vehiclepositions": msg(1, vehicle("1506", "bus1", "001"), vehicle("1507", "gone", "")), "tripupdates": msg(1)})
	wants(t, got, "some trips' routes couldn't be told", "| Vehicles on a trip whose route isn't known | 1 | 1 |")
}

func TestSacRTOutage(t *testing.T) {
	got := sacrt(t, map[string][]byte{"vehiclepositions": msg(1, vehicle("1506", "", "")), "tripupdates": msg(1), "servicealerts": msg(1)})
	wants(t, got, "record again")
}

func TestSacRTTooLittleRead(t *testing.T) {
	buses := map[string][]byte{"vehiclepositions": msg(1, vehicle("1506", "bus1", "001")), "tripupdates": msg(1)}
	noTrips := map[string][]byte{"vehiclepositions": buses["vehiclepositions"]}
	wants(t, sacrt(t, noTrips), "too little was read")     // one feed failed throughout
	wants(t, sacrtOf(t, 60, buses), "too little was read") // stopped early
	train := map[string][]byte{"vehiclepositions": msg(1, vehicle("301", "gold1", ""))}
	wants(t, sacrtOf(t, 60, train), "**Light rail is in the feeds.**")
}

func TestSacRTVehiclesWithoutAnID(t *testing.T) {
	a, b := position("1", "bus1", "001", -121, 38), position("2", "bus1", "001", -121, 38)
	wants(t, sacrt(t, map[string][]byte{"vehiclepositions": msg(1, a, b)}), "| Vehicles | 2 | 2 |", "| Vehicles on a trip | 2 | 2 |")
}
