package main

import (
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/pronei/caltrip/services/live/internal/webpush"
)

func TestWritesAPairIntoAPipeOnly(t *testing.T) {
	r, w, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := run(w); err != nil {
		t.Fatal(err)
	}
	w.Close()
	b, _ := io.ReadAll(r)
	lines := strings.Split(strings.TrimSpace(string(b)), "\n")
	if len(lines) != 2 {
		t.Fatalf("%d lines, want two", len(lines))
	}
	public, ok1 := strings.CutPrefix(lines[0], "VAPID_PUBLIC_KEY=")
	private, ok2 := strings.CutPrefix(lines[1], "VAPID_PRIVATE_KEY=")
	if _, err := webpush.ParseKeys(public, private); !ok1 || !ok2 || err != nil {
		t.Errorf("not a usable pair: %v", err)
	}

	path := filepath.Join(t.TempDir(), "out")
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	null, err := os.OpenFile(os.DevNull, os.O_WRONLY, 0) // a character device, as a terminal is
	if err != nil {
		t.Fatal(err)
	}
	defer null.Close()
	for _, out := range []*os.File{f, null} {
		if run(out) == nil {
			t.Errorf("wrote a key to %s", out.Name())
		}
	}
	if b, _ := os.ReadFile(path); len(b) != 0 {
		t.Error("the file isn't empty")
	}
}
