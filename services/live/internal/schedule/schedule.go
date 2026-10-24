// Package schedule loads the compact Caltrain schedule JSON that packages/data
// generates from the published GTFS (packages/data/generated/caltrain.json)
// and answers the questions the merge step asks of it: which trains run on a
// service day, which station a GTFS-RT stop id belongs to, and when a train is
// scheduled at a station.
package schedule

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"
)

// File is the on-disk shape. Field names follow the TypeScript types in
// docs/data.md (Station, Train); tripId, serviceId, route, platforms and
// services are the extra keys the realtime join needs.
type File struct {
	GeneratedAt string    `json:"generatedAt,omitempty"`
	FeedVersion string    `json:"feedVersion,omitempty"`
	Timezone    string    `json:"timezone,omitempty"`
	Source      string    `json:"source,omitempty"`
	Stations    []Station `json:"stations"`
	Services    []Service `json:"services"`
	Trains      []Train   `json:"trains"`
}

type Station struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	Short   string  `json:"short"`
	Zone    int     `json:"zone"`
	Lat     float64 `json:"lat"`
	Lon     float64 `json:"lon"`
	Express bool    `json:"express"`
	// Platforms are the GTFS child stop ids (one per direction for Caltrain);
	// GTFS-RT stop_time_updates and alerts name these, not the station.
	Platforms []string `json:"platforms,omitempty"`
}

// Service is a GTFS calendar entry with its calendar_dates exceptions folded in.
type Service struct {
	ID      string   `json:"id"`
	Days    [7]bool  `json:"days"` // Monday first, as in calendar.txt
	Start   string   `json:"start"`
	End     string   `json:"end"`
	Added   []string `json:"added,omitempty"`
	Removed []string `json:"removed,omitempty"`
}

type Train struct {
	Number    string `json:"number"`
	TripID    string `json:"tripId,omitempty"`
	ServiceID string `json:"serviceId"`
	Route     string `json:"route,omitempty"`
	Service   string `json:"service"`   // express | limited | local | weekend | south-county
	Direction string `json:"direction"` // nb | sb
	Stops     []Stop `json:"stops"`
}

type Stop struct {
	StationID string `json:"stationId"`
	Departs   string `json:"departs"`
	Arrives   string `json:"arrives,omitempty"`
}

// Schedule is the loaded, indexed form of File.
type Schedule struct {
	FeedVersion string
	Location    *time.Location
	Stations    []Station
	Trains      []*Train

	stationByID   map[string]*Station
	stationByStop map[string]string
	trainByTrip   map[string]*Train
	trainByNumber map[string]*Train
	services      map[string]*serviceDays
	stopMinutes   map[*Train][]stopTime
}

type stopTime struct{ arrive, depart int } // minutes after service-day midnight

type serviceDays struct {
	days       [7]bool
	start, end string
	added      map[string]bool
	removed    map[string]bool
}

func Load(path string) (*Schedule, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	s, err := Parse(b)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	return s, nil
}

func Parse(b []byte) (*Schedule, error) {
	var f File
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, err
	}
	return FromFile(&f)
}

func FromFile(f *File) (*Schedule, error) {
	if len(f.Stations) == 0 || len(f.Trains) == 0 {
		return nil, errors.New("schedule has no stations or no trains")
	}
	tz := f.Timezone
	if tz == "" {
		tz = "America/Los_Angeles"
	}
	loc, err := time.LoadLocation(tz)
	if err != nil {
		return nil, err
	}
	s := &Schedule{
		FeedVersion:   f.FeedVersion,
		Location:      loc,
		Stations:      f.Stations,
		stationByID:   map[string]*Station{},
		stationByStop: map[string]string{},
		trainByTrip:   map[string]*Train{},
		trainByNumber: map[string]*Train{},
		services:      map[string]*serviceDays{},
		stopMinutes:   map[*Train][]stopTime{},
	}
	for i := range s.Stations {
		st := &s.Stations[i]
		s.stationByID[st.ID] = st
		s.stationByStop[st.ID] = st.ID
		for _, p := range st.Platforms {
			s.stationByStop[p] = st.ID
		}
	}
	for _, sv := range f.Services {
		d := &serviceDays{days: sv.Days, start: sv.Start, end: sv.End, added: map[string]bool{}, removed: map[string]bool{}}
		for _, x := range sv.Added {
			d.added[x] = true
		}
		for _, x := range sv.Removed {
			d.removed[x] = true
		}
		s.services[sv.ID] = d
	}
	for i := range f.Trains {
		t := &f.Trains[i]
		if t.TripID == "" {
			t.TripID = t.Number
		}
		if len(t.Stops) < 2 {
			return nil, fmt.Errorf("train %s has %d stops", t.Number, len(t.Stops))
		}
		times := make([]stopTime, len(t.Stops))
		for j, st := range t.Stops {
			if _, ok := s.stationByID[st.StationID]; !ok {
				return nil, fmt.Errorf("train %s stops at unknown station %q", t.Number, st.StationID)
			}
			dep, err := ParseHHMM(st.Departs)
			if err != nil {
				return nil, fmt.Errorf("train %s at %s: %w", t.Number, st.StationID, err)
			}
			arr := dep
			if st.Arrives != "" {
				if arr, err = ParseHHMM(st.Arrives); err != nil {
					return nil, fmt.Errorf("train %s at %s: %w", t.Number, st.StationID, err)
				}
			}
			times[j] = stopTime{arrive: arr, depart: dep}
		}
		s.Trains = append(s.Trains, t)
		s.trainByTrip[t.TripID] = t
		s.trainByNumber[t.Number] = t
		s.stopMinutes[t] = times
	}
	return s, nil
}

func (s *Schedule) Station(id string) (*Station, bool) {
	st, ok := s.stationByID[id]
	return st, ok
}

// StationForStop maps a GTFS stop id (platform or station) to a station id.
func (s *Schedule) StationForStop(stopID string) (string, bool) {
	id, ok := s.stationByStop[stopID]
	return id, ok
}

func (s *Schedule) TrainByTrip(tripID string) (*Train, bool) {
	t, ok := s.trainByTrip[tripID]
	return t, ok
}

func (s *Schedule) TrainByNumber(n string) (*Train, bool) {
	t, ok := s.trainByNumber[n]
	return t, ok
}

// RunsOn reports whether t runs on the service day d (a local midnight).
func (s *Schedule) RunsOn(t *Train, d time.Time) bool {
	sv, ok := s.services[t.ServiceID]
	if !ok {
		return false
	}
	ymd := d.Format("20060102")
	if sv.removed[ymd] {
		return false
	}
	if sv.added[ymd] {
		return true
	}
	if ymd < sv.start || ymd > sv.end {
		return false
	}
	return sv.days[(int(d.Weekday())+6)%7]
}

// ServiceDay is local midnight of the calendar day containing t.
func (s *Schedule) ServiceDay(t time.Time) time.Time {
	l := t.In(s.Location)
	return time.Date(l.Year(), l.Month(), l.Day(), 0, 0, 0, 0, s.Location)
}

// At turns minutes-after-midnight on service day d into an instant. GTFS
// measures from "noon minus 12h", which equals midnight except across a DST
// change; adding wall-clock hours via time.Date gives the same result.
func (s *Schedule) At(d time.Time, minutes int) time.Time {
	return time.Date(d.Year(), d.Month(), d.Day(), 0, minutes, 0, 0, s.Location)
}

// StopTimes returns the scheduled arrival and departure at stop index i of t
// on service day d.
func (s *Schedule) StopTimes(t *Train, i int, d time.Time) (arrive, depart time.Time) {
	m := s.stopMinutes[t][i]
	return s.At(d, m.arrive), s.At(d, m.depart)
}

// StopIndex is the index of station in t's stops, or -1.
func (t *Train) StopIndex(stationID string) int {
	for i, st := range t.Stops {
		if st.StationID == stationID {
			return i
		}
	}
	return -1
}

// ParseHHMM reads "H:MM" or "HH:MM" (hours may exceed 23 for trips running
// past midnight) as minutes after midnight.
func ParseHHMM(v string) (int, error) {
	h, m, ok := strings.Cut(v, ":")
	if !ok {
		return 0, fmt.Errorf("bad time %q", v)
	}
	hh, err1 := strconv.Atoi(h)
	mm, err2 := strconv.Atoi(m)
	if err1 != nil || err2 != nil || hh < 0 || mm < 0 || mm > 59 {
		return 0, fmt.Errorf("bad time %q", v)
	}
	return hh*60 + mm, nil
}

// FormatHHMM is the inverse of ParseHHMM, wrapping at 24h for display.
func FormatHHMM(minutes int) string {
	minutes = ((minutes % 1440) + 1440) % 1440
	return fmt.Sprintf("%02d:%02d", minutes/60, minutes%60)
}

// StationIDs lists station ids in a stable order.
func (s *Schedule) StationIDs() []string {
	ids := make([]string, 0, len(s.Stations))
	for _, st := range s.Stations {
		ids = append(ids, st.ID)
	}
	sort.Strings(ids)
	return ids
}
