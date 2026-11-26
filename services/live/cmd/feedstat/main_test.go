package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"
	"google.golang.org/protobuf/proto"
)

// A network written for this test: VTA's Blue line only. SC:22 is a bus.
const testNetwork = `{
  "systems": [
    {"id": "caltrain", "operators": ["CT"], "lines": [{"id": "caltrain", "routeIds": ["CT:Local Weekday"], "stops": []}],
     "stations": [{"id": "millbrae", "stopIds": ["70061", "70062"]}]},
    {"id": "bart", "operators": ["BA"], "lines": [{"id": "bart:red", "routeIds": ["BA:Red-S"], "stops": []}],
     "stations": [{"id": "bart:millbrae", "stopIds": ["906403"]}]},
    {"id": "vta", "operators": ["SC"], "lines": [{"id": "vta:blue", "routeIds": ["SC:Blue"], "stops": []}],
     "stations": [{"id": "vta:ps-a", "stopIds": ["64747"]}]}
  ]
}`

func msg(ts uint64, entities ...*gtfs.FeedEntity) []byte {
	v := "2.0"
	m := &gtfs.FeedMessage{Header: &gtfs.FeedHeader{GtfsRealtimeVersion: &v, Timestamp: &ts}, Entity: entities}
	b, err := proto.Marshal(m)
	if err != nil {
		panic(err)
	}
	return b
}

func tripUpdate(id, trip, route, stop string, at int64) *gtfs.FeedEntity {
	return &gtfs.FeedEntity{Id: &id, TripUpdate: &gtfs.TripUpdate{
		Trip: &gtfs.TripDescriptor{TripId: &trip, RouteId: &route},
		StopTimeUpdate: []*gtfs.TripUpdate_StopTimeUpdate{{
			StopId:  &stop,
			Arrival: &gtfs.TripUpdate_StopTimeEvent{Time: &at},
		}},
	}}
}

func position(id, trip, route string, lon, lat float32) *gtfs.FeedEntity {
	return &gtfs.FeedEntity{Id: &id, Vehicle: &gtfs.VehiclePosition{
		Trip:     &gtfs.TripDescriptor{TripId: &trip, RouteId: &route},
		Position: &gtfs.Position{Longitude: &lon, Latitude: &lat},
	}}
}

func writeFrame(t *testing.T) (dir, network string) {
	t.Helper()
	root := t.TempDir()
	network = filepath.Join(root, "network.json")
	if err := os.WriteFile(network, []byte(testNetwork), 0o644); err != nil {
		t.Fatal(err)
	}
	dir = filepath.Join(root, "bay")
	frame := filepath.Join(dir, "20261127T170000Z")
	if err := os.MkdirAll(frame, 0o755); err != nil {
		t.Fatal(err)
	}
	files := map[string][]byte{
		"regional-tripupdates.pb": msg(1795712400,
			tripUpdate("1", "SC:3001", "SC:Blue", "64747", 1795712460),
			tripUpdate("2", "SC:9001", "SC:22", "1234", 1795712460)),
		"regional-vehiclepositions.pb": msg(1795712400,
			position("1", "SC:3001", "SC:Blue", -121.9, 37.4),
			position("2", "SC:9001", "SC:22", -121.95, 37.35)),
	}
	for name, b := range files {
		if err := os.WriteFile(filepath.Join(frame, name), b, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir, network
}

func TestTrimKeepsOnlyDrawnRoutes(t *testing.T) {
	dir, network := writeFrame(t)
	n, err := loadNetwork(network)
	if err != nil {
		t.Fatal(err)
	}
	if err := trim(dir, n); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"regional-tripupdates.pb", "regional-vehiclepositions.pb"} {
		b, err := os.ReadFile(filepath.Join(dir, "20261127T170000Z", name))
		if err != nil {
			t.Fatal(err)
		}
		var m gtfs.FeedMessage
		if err := proto.Unmarshal(b, &m); err != nil {
			t.Fatal(err)
		}
		if len(m.Entity) != 1 {
			t.Fatalf("%s: %d entities after trim, want 1", name, len(m.Entity))
		}
		e := m.Entity[0]
		route := e.GetTripUpdate().GetTrip().GetRouteId()
		if e.Vehicle != nil {
			route = e.GetVehicle().GetTrip().GetRouteId()
		}
		if route != "SC:Blue" {
			t.Errorf("%s: kept route %q, want SC:Blue", name, route)
		}
	}
}

func TestMeasureCountsTripsPerSystem(t *testing.T) {
	dir, network := writeFrame(t)
	n, err := loadNetwork(network)
	if err != nil {
		t.Fatal(err)
	}
	out, err := measure(dir, n, nil)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(out, "| vta | 1 | 1 |") {
		t.Errorf("no row `| vta | 1 | 1 |` in:\n%s", out)
	}
}

func TestBARTStopsFromStopsTxt(t *testing.T) {
	in := `"stop_id","stop_code","stop_name","stop_desc","stop_lat","stop_lon","zone_id","stop_url","location_type","parent_station","platform_code"
"W40-3","906403","Millbrae (Caltrain Transfer Platform)","","37.6","-122.38","MLBR","","0","MLBR","3"
"MLBR","906409","Millbrae","","37.6","-122.38","MLBR","","1","",""
"MLBR_1","","Main Entrance","","37.6","-122.38","MLBR","","2","MLBR",""
`
	var b strings.Builder
	if err := bartStops(strings.NewReader(in), &b, "72"); err != nil {
		t.Fatal(err)
	}
	got := b.String()
	if !strings.Contains(got, "W40-3,906403\n") || strings.Contains(got, "MLBR_1") || strings.Contains(got, "MLBR,") {
		t.Errorf("want only the platform row W40-3,906403:\n%s", got)
	}
}
