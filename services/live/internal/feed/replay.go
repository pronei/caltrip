package feed

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"time"
)

// Replay serves recorded polls (testdata/recorded/<UTC stamp>/<kind>.pb) on a
// virtual clock that starts at the first recording and loops after the last,
// so the service runs end to end without an API key. Everything computed from
// a replay is labelled illustrative: real data, but not about now.
type Replay struct {
	frames []frame
	start  time.Time
	span   time.Duration
	wall   func() time.Time
}

type frame struct {
	at   time.Time
	data map[Kind][]byte
}

// LoadReplay reads every subdirectory of dir as one recorded poll.
func LoadReplay(dir string, wall func() time.Time) (*Replay, error) {
	if wall == nil {
		wall = time.Now
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var frames []frame
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		f := frame{data: map[Kind][]byte{}}
		for _, k := range Kinds {
			b, err := os.ReadFile(filepath.Join(dir, e.Name(), string(k)+".pb"))
			if err != nil {
				return nil, fmt.Errorf("replay %s: %w", e.Name(), err)
			}
			f.data[k] = b
		}
		// The network feeds are in newer recordings only (testdata/bay).
		for _, k := range NetworkKinds {
			b, err := os.ReadFile(filepath.Join(dir, e.Name(), string(k)+".pb"))
			if errors.Is(err, fs.ErrNotExist) {
				continue
			}
			if err != nil {
				return nil, fmt.Errorf("replay %s: %w", e.Name(), err)
			}
			f.data[k] = b
		}
		m, err := Decode(f.data[TripUpdates])
		if err != nil {
			return nil, fmt.Errorf("replay %s: %w", e.Name(), err)
		}
		f.at = time.Unix(int64(m.GetHeader().GetTimestamp()), 0)
		frames = append(frames, f)
	}
	if len(frames) == 0 {
		return nil, errors.New("replay: no recordings in " + dir)
	}
	sort.Slice(frames, func(i, j int) bool { return frames[i].at.Before(frames[j].at) })
	gap := time.Minute
	if len(frames) > 1 {
		gap = frames[len(frames)-1].at.Sub(frames[0].at) / time.Duration(len(frames)-1)
	}
	return &Replay{
		frames: frames,
		start:  wall(),
		span:   frames[len(frames)-1].at.Sub(frames[0].at) + gap,
		wall:   wall,
	}, nil
}

// Now is the virtual time: the first recording's timestamp plus wall time
// elapsed since load, wrapping every span. It jumps back at each wrap; the
// poller treats that as a restart.
func (r *Replay) Now() time.Time {
	el := r.wall().Sub(r.start)
	return r.frames[0].at.Add(el % r.span)
}

func (r *Replay) Fetch(_ context.Context, k Kind) ([]byte, error) {
	now := r.Now()
	i := sort.Search(len(r.frames), func(i int) bool { return r.frames[i].at.After(now) }) - 1
	if i < 0 {
		i = 0
	}
	b, ok := r.frames[i].data[k]
	if !ok {
		return nil, fmt.Errorf("%s: %w", k, ErrNoSource)
	}
	return b, nil
}

// Frames is the number of recorded polls.
func (r *Replay) Frames() int { return len(r.frames) }
