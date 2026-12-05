// Package merge joins the published schedule with the 511 GTFS-Realtime feeds
// into the payloads the web app reads: departures per station, one view per
// train, vehicle positions and targeted alerts. It also diffs successive
// states so the SSE layer only sends what changed.
package merge

import "time"

// Provenance says where a value came from (docs/data.md). Values joined from
// a replayed recording are real but not about now, so they are illustrative.
type Provenance string

const (
	FromSchedule     Provenance = "schedule"
	FromLive         Provenance = "live"
	FromIllustrative Provenance = "illustrative"
)

// Header is on every payload: when the feed behind the view was published
// (trip updates for stations and trips, vehicle positions for the map),
// whether that feed is stale (Feed.Stale), and whether it is the 511 feed or
// a replay.
type Header struct {
	AsOf   *time.Time `json:"asOf"`
	Stale  bool       `json:"stale"`
	Source string     `json:"source"` // "511" | "replay"
}

// Departure matches the Departure type in packages/data, plus the absolute
// instants and the train's direction and terminus so a client can sort and
// label rows without the schedule.
type Departure struct {
	Train       string     `json:"train"`
	Service     string     `json:"service"`
	Direction   string     `json:"direction"`
	Destination string     `json:"destination"`
	Departs     string     `json:"departs"`
	ScheduledAt time.Time  `json:"scheduledAt"`
	ExpectedAt  *time.Time `json:"expectedAt,omitempty"`
	// ArrivesAt and LeavesAt are 511's own arrival and departure events for
	// this train at this stop, as 511 sent them: never from the timetable or
	// a delay carried from another stop. No ArrivesAt at a train's first stop.
	// The Station view tells "arriving", "at the platform" and "departing"
	// apart with them.
	ArrivesAt    *time.Time `json:"arrivesAt,omitempty"`
	LeavesAt     *time.Time `json:"leavesAt,omitempty"`
	DelayMinutes *int       `json:"delayMinutes,omitempty"`
	Status       string     `json:"status"` // scheduled | boarding | departed | cancelled
	Provenance   Provenance `json:"provenance"`
}

type VehiclePosition struct {
	Train      string     `json:"train"`
	Service    string     `json:"service,omitempty"`   // so the map can draw the train without the schedule
	Direction  string     `json:"direction,omitempty"` // nb | sb
	Lat        float64    `json:"lat"`
	Lon        float64    `json:"lon"`
	Bearing    *float32   `json:"bearing,omitempty"`
	Between    [2]string  `json:"between"`
	Fraction   float64    `json:"fraction"`
	AsOf       time.Time  `json:"asOf"`
	Provenance Provenance `json:"provenance"`
	// Estimated is "stop-times" when the service placed the train from 511's
	// expected stop times because 511's reported point contradicted them;
	// lat/lon are then on the straight line between the two stations, AsOf is
	// the trip-updates copy's, and there is no bearing. Absent for 511's fix.
	Estimated string `json:"estimated,omitempty"`
}

type Affects struct {
	StationIDs   []string `json:"stationIds"`
	TrainNumbers []string `json:"trainNumbers"`
	RouteIDs     []string `json:"routeIds"`
	// AgencyWide is set when the alert names the agency rather than a stop,
	// train or route, so a client shows it whatever trips are saved.
	AgencyWide bool `json:"agencyWide,omitempty"`
	// Elevators the alert names as its stop (511's accessibility alerts name
	// "SMT-01-NB"); the station is also in StationIDs.
	Elevators []AffectedElevator `json:"elevators,omitempty"`
}

// AffectedElevator is an elevator an alert names, with its station and the
// GTFS name ("San Mateo Northbound").
type AffectedElevator struct {
	ID        string `json:"id"`
	StationID string `json:"stationId"`
	Name      string `json:"name"`
}

type Alert struct {
	ID         string     `json:"id"`
	Severity   string     `json:"severity"` // minor | major | planned | info (AlertCard)
	Title      string     `json:"title"`
	Body       string     `json:"body"`
	Effect     string     `json:"effect,omitempty"` // GTFS-RT effect, kebab-case
	URL        string     `json:"href,omitempty"`
	Affects    Affects    `json:"affects"`
	StartsAt   time.Time  `json:"startsAt"`
	EndsAt     *time.Time `json:"endsAt,omitempty"`
	Provenance Provenance `json:"provenance"`
}

// AlertsFreshness is the alerts part of a station or trip view (#158). The
// header follows trip updates, but the alerts come from the last good
// service-alerts copy, which can be much older when that feed's polls fail:
// these say when that copy was published (null before it has arrived) and
// whether that feed is stale (Feed.Stale), as the alerts view's header does.
type AlertsFreshness struct {
	AlertsAsOf  *time.Time `json:"alertsAsOf"`
	AlertsStale bool       `json:"alertsStale"`
}

// StationView is the payload of /now/station/{id} and the snapshot event of
// /sse/station/{id}.
type StationView struct {
	Header
	Station    string      `json:"station"`
	Departures []Departure `json:"departures"`
	Alerts     []Alert     `json:"alerts"`
	AlertsFreshness
}

type TripStop struct {
	StationID    string     `json:"stationId"`
	Departs      string     `json:"departs"`
	Arrives      string     `json:"arrives,omitempty"`
	ScheduledAt  time.Time  `json:"scheduledAt"`
	ExpectedAt   *time.Time `json:"expectedAt,omitempty"`
	DelayMinutes *int       `json:"delayMinutes,omitempty"`
	Status       string     `json:"status"` // upcoming | departed | skipped | cancelled
	Provenance   Provenance `json:"provenance"`
}

// TripView is the payload of /sse/trip/{train}.
type TripView struct {
	Header
	Train       string           `json:"train"`
	Service     string           `json:"service"`
	Direction   string           `json:"direction"`
	ServiceDate string           `json:"serviceDate,omitempty"` // YYYY-MM-DD of the run shown
	RunsToday   bool             `json:"runsToday"`
	Status      string           `json:"status"` // scheduled | running | finished | cancelled | not-running
	Stops       []TripStop       `json:"stops"`
	Position    *VehiclePosition `json:"position"`
	Alerts      []Alert          `json:"alerts"`
	AlertsFreshness
}

// VehiclesView is the payload of /now/vehicles and the snapshot event of
// /sse/vehicles: every train 511 currently places, for the map.
type VehiclesView struct {
	Header
	Vehicles []VehiclePosition `json:"vehicles"`
}

// AlertsView is the payload of /now/alerts and the snapshot event of
// /sse/alerts: every current and planned alert on the line, unfiltered. Its
// header follows the service-alerts feed.
type AlertsView struct {
	Header
	Alerts []Alert `json:"alerts"`
}

// State is everything one poll produces.
type State struct {
	Header
	Stations  map[string]*StationView
	Trips     map[string]*TripView
	Positions []VehiclePosition
	Vehicles  *VehiclesView
	Alerts    []Alert
	// Line is Alerts with the service-alerts feed's header, for /sse/alerts.
	Line *AlertsView
}
