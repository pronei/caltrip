package history

import (
	"encoding/json"
	"testing"
	"time"
)

var pacific, _ = time.LoadLocation("America/Los_Angeles")

// put records a finished run of train on date, late by lateMin minutes (or
// cancelled), as if it had been observed.
func (k *Keeper) put(date, train string, lateMin int, cancelled bool) {
	k.mu.Lock()
	defer k.mu.Unlock()
	d := k.day(date)
	at, _ := time.ParseInLocation(time.DateOnly, date, pacific)
	arr := at.Add(9 * time.Hour)
	r := Run{Cancelled: cancelled, SeenAt: arr.Add(-time.Hour)}
	if !cancelled {
		sec := lateMin * 60
		pred := arr.Add(-10 * time.Minute)
		r.LateSec, r.PredictedAt, r.ArrivesAt = &sec, &pred, &arr
	}
	d.runs[train] = &runState{Run: r, stops: map[int]pred{}}
	d.version++
	k.ver++
}

func file(t *testing.T, k *Keeper) File {
	t.Helper()
	b, _ := k.File()
	var f File
	if err := json.Unmarshal(b, &f); err != nil {
		t.Fatal(err)
	}
	return f
}

func TestSpansCountPacificDays(t *testing.T) {
	// 5 PM on Tuesday Dec 8 in California is 1 AM Wednesday Dec 9 in UTC:
	// today is still Dec 8, and the 7 days are Dec 2 to 8.
	c := &fixedClock{t: time.Date(2026, 12, 9, 1, 0, 0, 0, time.UTC)}
	k := New(Options{Location: pacific, Now: c.now})
	k.put("2026-12-08", "522", 1, false)
	k.put("2026-12-02", "522", 2, false)
	k.put("2026-12-01", "522", 9, false) // eighth day back: in 30, not 7
	k.put("2026-11-09", "522", 0, false) // thirtieth day back
	k.put("2026-11-08", "522", 0, false) // thirty-first: neither
	f := file(t, k)
	got := f.Trains["522"]
	if got.D7.Days != 2 || got.D30.Days != 4 {
		t.Errorf("522: 7 days %d, 30 days %d; want 2 and 4", got.D7.Days, got.D30.Days)
	}
	if got.D7.OnTime != 2 || got.D30.OnTime != 3 {
		t.Errorf("522 on time: %d of 7, %d of 30; want 2 and 3", got.D7.OnTime, got.D30.OnTime)
	}
	if f.Since == nil || *f.Since != "2026-11-09" || f.OnTimeUnderMinutes != 6 || f.Source != "511" {
		t.Errorf("file = %+v", f)
	}
}

func TestMedianOfAnEvenNumberOfDays(t *testing.T) {
	c := &fixedClock{t: time.Date(2026, 12, 9, 1, 0, 0, 0, time.UTC)}
	k := New(Options{Location: pacific, Now: c.now})
	for i, late := range []int{1, 8, 2, 3} { // 1 2 3 8: the middle two are 2 and 3, so 2.5, rounded to 3
		k.put(time.Date(2026, 12, 8-i, 0, 0, 0, 0, pacific).Format(time.DateOnly), "522", late, false)
	}
	if m := file(t, k).Trains["522"].D7.MedianLate; m == nil || *m != 3 {
		t.Errorf("median = %v, want 3 (2.5 rounded)", m)
	}
	if m := medianMinutes([]int{60, 180, 240}); *m != 3 {
		t.Errorf("odd median = %d, want 3", *m)
	}
	if m := medianMinutes([]int{-120, -60}); *m != -2 {
		t.Errorf("early median = %d, want -2 (-1.5 away from zero)", *m)
	}
	if m := medianMinutes(nil); m != nil {
		t.Errorf("median of nothing = %d, want null", *m)
	}
}

func TestCancelledCountsAsCancelledNotLate(t *testing.T) {
	c := &fixedClock{t: time.Date(2026, 12, 9, 1, 0, 0, 0, time.UTC)}
	k := New(Options{Location: pacific, Now: c.now})
	k.put("2026-12-08", "522", 0, true)
	k.put("2026-12-07", "522", 2, false)
	k.put("2026-12-06", "522", 7, false)
	s := file(t, k).Trains["522"].D7
	if s.Days != 3 || s.Cancelled != 1 || s.OnTime != 1 || s.MedianLate == nil || *s.MedianLate != 5 {
		t.Errorf("span = %+v (median %v), want 3 days, 1 cancelled, 1 on time, median of 2 and 7 = 5", s, *s.MedianLate)
	}
}

func TestARunNotFinishedIsntCounted(t *testing.T) {
	c := &fixedClock{t: time.Date(2026, 12, 8, 16, 0, 0, 0, time.UTC)} // 8 AM Pacific, before put's 9 AM arrival
	k := New(Options{Location: pacific, Now: c.now})
	k.put("2026-12-08", "522", 1, false)
	if _, ok := file(t, k).Trains["522"]; ok {
		t.Fatal("a run still on its way was counted")
	}
	c.t = c.t.Add(2 * time.Hour) // nothing observed since; the file catches up with the clock
	if got := file(t, k).Trains["522"]; got.D7.Days != 1 {
		t.Errorf("after it arrived: %+v", got)
	}
}

func TestTheETagFollowsTheFigures(t *testing.T) {
	c := &fixedClock{t: time.Date(2026, 12, 9, 1, 0, 0, 0, time.UTC)}
	k := New(Options{Location: pacific, Now: c.now})
	k.put("2026-12-08", "522", 1, false)
	_, e1 := k.File()
	c.t = c.t.Add(10 * time.Minute)
	k.mu.Lock()
	k.ver++ // something observed that changed nothing the file says
	k.mu.Unlock()
	_, e2 := k.File()
	k.put("2026-12-08", "524", 1, false)
	_, e3 := k.File()
	if e1 != e2 || e2 == e3 {
		t.Errorf("etags %s %s %s: want the same until a figure changes", e1, e2, e3)
	}
}

func TestEmptyFile(t *testing.T) {
	k := New(Options{Location: pacific, Replay: true})
	f := file(t, k)
	if f.Since != nil || len(f.Trains) != 0 || f.Source != "replay" {
		t.Errorf("empty file = %+v", f)
	}
}
