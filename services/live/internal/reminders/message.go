package reminders

import (
	"encoding/json"
	"fmt"
	"math"
	"time"
)

// Payload is what the service worker is sent. It shows the title and body as
// they are, so every word a rider reads is written here.
type Payload struct {
	V     int    `json:"v"`
	ID    string `json:"id"`
	Title string `json:"title"`
	Body  string `json:"body"`
	Tag   string `json:"tag"`
	URL   string `json:"url"`
}

const (
	replayed      = "Replayed 511 recording (illustrative)."
	timetableTime = "Timetable time: no live times right now."
)

// message writes the notification for r as planned: where its time comes from
// is always in it.
func message(r *Reminder, n Names, p plan, now time.Time, replay bool) []byte {
	clock := func(t time.Time) string {
		if n.Location != nil {
			t = t.In(n.Location)
		}
		return t.Format("3:04 PM")
	}
	out := Payload{V: 1, ID: r.ID, Tag: "caltrip-r-" + r.ID, URL: n.Path}
	if p.off {
		out.Title = n.Trip + " is cancelled"
		if p.live.Skipped {
			out.Title = n.Trip + " won't stop at " + n.Stop
		}
		out.Body = fmt.Sprintf("The %s from %s. From 511 at %s.", clock(r.ScheduledAt), n.Stop, clock(p.live.AsOf))
	} else {
		// Whole minutes toward the timetable's, so the title, the lateness and
		// the timetable add up, and a late train is never told later than it is.
		late := int(p.depart.Sub(r.ScheduledAt) / time.Minute)
		out.Title = n.Trip + " leaves at " + clock(r.ScheduledAt.Add(time.Duration(late)*time.Minute))
		in := "Leaving now"
		if m := int(math.Round(p.depart.Sub(now).Minutes())); m > 0 {
			in = fmt.Sprintf("In about %d min", m)
		}
		out.Body = in + " from " + n.Stop
		if p.basis != BasisLive {
			out.Body += ". " + timetableTime
		} else {
			switch {
			case late > 0:
				out.Body += fmt.Sprintf(", %d min late.", late)
			case late < 0:
				out.Body += fmt.Sprintf(", %d min early.", -late)
			default:
				out.Body += ", on time."
			}
			if replay { // a recording isn't live
				out.Body += " From 511 at " + clock(p.live.AsOf) + "."
			} else {
				out.Body += " Live from 511 at " + clock(p.live.AsOf) + "."
			}
		}
	}
	if replay {
		out.Body += " " + replayed
	}
	b, _ := json.Marshal(out) // strings and an int: it can't fail
	return b
}
