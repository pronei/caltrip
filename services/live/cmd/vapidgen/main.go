// Command vapidgen makes the VAPID pair reminders are signed with and writes
// it as VAPID_PUBLIC_KEY= and VAPID_PRIVATE_KEY= lines, only into a pipe:
// never to a terminal or a file. scripts/set-push-secrets.sh pipes it into
// `fly secrets import`.
package main

import (
	"errors"
	"fmt"
	"io"
	"os"

	"github.com/pronei/caltrip/services/live/internal/webpush"
)

func main() {
	if err := run(os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "vapidgen:", err)
		os.Exit(1)
	}
}

func run(out *os.File) error {
	st, err := out.Stat()
	if err != nil {
		return err
	}
	if st.Mode()&os.ModeNamedPipe == 0 {
		return errors.New("refusing to write a private key to a terminal or a file; run scripts/set-push-secrets.sh")
	}
	return write(out)
}

func write(w io.Writer) error {
	k, err := webpush.Generate()
	if err != nil {
		return err
	}
	private, err := k.Private()
	if err != nil {
		return err
	}
	_, err = fmt.Fprintf(w, "VAPID_PUBLIC_KEY=%s\nVAPID_PRIVATE_KEY=%s\n", k.Public(), private)
	return err
}
