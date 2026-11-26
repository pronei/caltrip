package feed

import (
	"os"
	"testing"

	gtfs "github.com/MobilityData/gtfs-realtime-bindings/golang/gtfs"
	"google.golang.org/protobuf/proto"
)

// untrimmedRegionalBytes is the largest untrimmed regional response the
// recording measured (docs/handoff/live-systems-measurement.md).
const untrimmedRegionalBytes = 8 << 20

// BenchmarkRegionalDecode decodes a regional-sized response: recorded
// Caltrain trip updates repeated to that size. Its B/op is the heap one poll
// of the regional feed costs before it is trimmed.
func BenchmarkRegionalDecode(b *testing.B) {
	raw, err := os.ReadFile("../../testdata/evening/20261030T004955Z/tripupdates.pb")
	if err != nil {
		b.Fatal(err)
	}
	var one gtfs.FeedMessage
	if err := proto.Unmarshal(raw, &one); err != nil {
		b.Fatal(err)
	}
	big := &gtfs.FeedMessage{Header: one.Header}
	for n := untrimmedRegionalBytes/len(raw) + 1; n > 0; n-- {
		big.Entity = append(big.Entity, one.Entity...)
	}
	body, err := proto.Marshal(big)
	if err != nil {
		b.Fatal(err)
	}
	b.SetBytes(int64(len(body)))
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := Decode(body); err != nil {
			b.Fatal(err)
		}
	}
}
