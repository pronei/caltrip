package netview

import (
	"bytes"
	"encoding/json"

	"github.com/pronei/caltrip/services/live/internal/merge"
)

// DiffNetwork is DiffVehicles for the network view: vehicles keyed by ID, the
// systems' rows whole when any changed.
func DiffNetwork(old, new *NetworkView) (merge.Event, bool) {
	if old == nil {
		return merge.Event{Type: merge.EventSnapshot, Data: new}, true
	}
	p := NetworkPatch{Header: new.Header, EverySeconds: new.EverySeconds}
	p.Vehicles = merge.DiffKeyed(old.Vehicles, new.Vehicles, func(v Vehicle) string { return v.ID })
	systems := !sameJSON(old.Systems, new.Systems)
	if systems {
		p.Systems = new.Systems
	}
	return merge.Finish(old.Header, new.Header, p, p.Vehicles == nil && !systems && old.EverySeconds == new.EverySeconds)
}

func sameJSON(a, b any) bool {
	x, err1 := json.Marshal(a)
	y, err2 := json.Marshal(b)
	return err1 == nil && err2 == nil && bytes.Equal(x, y)
}
