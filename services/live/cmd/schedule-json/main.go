// Command schedule-json converts an unzipped Caltrain GTFS directory (or a
// .zip) into the compact schedule JSON the live service reads. packages/data
// owns the canonical generated/caltrain.json; this produces testdata and a
// stand-in for running the service before that file exists.
//
//	go run ./cmd/schedule-json -gtfs path/to/gtfs.zip -o testdata/schedule/caltrain.json
package main

import (
	"archive/zip"
	"encoding/json"
	"flag"
	"io/fs"
	"log"
	"os"
	"strings"
	"time"

	"github.com/pronei/caltrip/services/live/internal/schedule"
)

func main() {
	src := flag.String("gtfs", "", "GTFS directory or .zip")
	out := flag.String("o", "-", "output file, - for stdout")
	flag.Parse()
	if *src == "" {
		flag.Usage()
		os.Exit(2)
	}

	var fsys fs.FS
	if strings.HasSuffix(*src, ".zip") {
		zr, err := zip.OpenReader(*src)
		if err != nil {
			log.Fatal(err)
		}
		defer zr.Close()
		fsys = zr
	} else {
		fsys = os.DirFS(*src)
	}

	f, err := schedule.FromGTFS(fsys)
	if err != nil {
		log.Fatal(err)
	}
	f.GeneratedAt = time.Now().UTC().Format(time.RFC3339)
	if _, err := schedule.FromFile(f); err != nil {
		log.Fatalf("generated schedule does not load: %v", err)
	}

	b, err := json.Marshal(f)
	if err != nil {
		log.Fatal(err)
	}
	b = append(b, '\n')
	if *out == "-" {
		os.Stdout.Write(b)
		return
	}
	if err := os.WriteFile(*out, b, 0o644); err != nil {
		log.Fatal(err)
	}
	log.Printf("%s: %d stations, %d trains, %d services, feed %s", *out, len(f.Stations), len(f.Trains), len(f.Services), f.FeedVersion)
}
