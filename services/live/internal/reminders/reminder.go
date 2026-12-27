// Package reminders keeps the reminders riders set and sends each one as a Web
// Push message before its departure. A reminder names its own operator, trip,
// stop, scheduled departure and lead; operators sit behind a registry
// (Operator), so nothing here assumes Caltrain. There is no account: the push
// subscription is the identity, and a reminder is deleted once it is sent.
package reminders

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/pronei/caltrip/services/live/internal/webpush"
)

const (
	// KindDepart rings before a departure. It is the only kind so far.
	KindDepart = "depart"

	MinLead, MaxLead = 1, 120 // minutes
	// PerEndpoint and Max are how many reminders may be pending.
	PerEndpoint = 4
	Max         = 5000
	// MaxAhead is how far ahead a departure may be.
	MaxAhead = 7 * 24 * time.Hour
	// KeepAfter is how long past its scheduled departure a reminder that
	// hasn't been sent is kept.
	KeepAfter = 15 * time.Minute
	// One client address may have PerClient pending, and set DailyPerClient in a
	// day. Riders share addresses (a train's Wi-Fi, a mobile carrier's gateway), so
	// the numbers are far above a household's: they stop one address filling the
	// store, not a platform of riders.
	PerClient      = 60
	DailyPerClient = 200
	// maxEndpoint is far above any push service's address.
	maxEndpoint = 1024
	// maxStored keeps the stored object, measured as written, under what the
	// store reads back (4 MB).
	maxStored = 3 << 20
)

// Reminder is one pending reminder, as stored.
type Reminder struct {
	ID          string    `json:"id"`
	Kind        string    `json:"kind"`
	Operator    string    `json:"operator"`
	Trip        string    `json:"trip"`
	Stop        string    `json:"stop"`
	ScheduledAt time.Time `json:"scheduledAt"`
	LeadMinutes int       `json:"leadMinutes"`
	Endpoint    string    `json:"endpoint"`
	P256dh      string    `json:"p256dh"`
	Auth        string    `json:"auth"`
	CreatedAt   time.Time `json:"createdAt"`

	// In memory only.
	bytes   int    // its length as stored
	client  string // the salted hash of the address that set it; "" once restarted
	refused int    // how many times the push service refused it for good (4xx)
}

func (r *Reminder) lead() time.Duration  { return time.Duration(r.LeadMinutes) * time.Minute }
func (r *Reminder) expiresAt() time.Time { return r.ScheduledAt.Add(KeepAfter) }
func (r *Reminder) sub() webpush.Subscription {
	return webpush.Subscription{Endpoint: r.Endpoint, P256dh: r.P256dh, Auth: r.Auth}
}

// id is the first 22 base64url characters of the SHA-256 of what makes a
// reminder this one: the lead isn't part of it, so changing the lead updates
// it. Nobody can guess it without the endpoint, so knowing it is what allows
// deleting the reminder.
func (r *Reminder) id() string {
	sum := sha256.Sum256([]byte(strings.Join([]string{r.Endpoint, r.Kind, r.Operator, r.Trip, r.Stop, r.ScheduledAt.UTC().Format(time.RFC3339)}, "\n")))
	return base64.RawURLEncoding.EncodeToString(sum[:])[:22]
}

// encode is v as stored: json.Marshal would write each & as six bytes.
func encode(v any) ([]byte, error) {
	var b bytes.Buffer
	e := json.NewEncoder(&b)
	e.SetEscapeHTML(false)
	err := e.Encode(v)
	return bytes.TrimSuffix(b.Bytes(), []byte("\n")), err
}

// measure sets the reminder's length in the stored list, comma included.
func (r *Reminder) measure() {
	b, _ := encode(r) // strings, times and an int: it can't fail
	r.bytes = len(b) + 1
}

// endpointHash is how a log line names an endpoint.
func endpointHash(endpoint string) string {
	sum := sha256.Sum256([]byte(endpoint))
	return hex.EncodeToString(sum[:4])
}

// Code is why a request was refused: the "error" of the HTTP API's answer.
type Code string

const (
	BadRequest   Code = "bad-request"
	TooMany      Code = "too-many"
	BadOperator  Code = "operator"
	UnknownTrip  Code = "unknown-trip"
	Mismatch     Code = "mismatch"
	BadLead      Code = "lead"
	Past         Code = "past"
	TooFar       Code = "too-far"
	EndpointHost Code = "endpoint-host"
	Cancelled    Code = "cancelled"
	PushOff      Code = "push-off"
	Full         Code = "full"
)

func (c Code) Error() string { return "reminders: " + string(c) }

// Status is the code's HTTP status.
func (c Code) Status() int {
	switch c {
	case BadRequest:
		return http.StatusBadRequest
	case TooMany:
		return http.StatusConflict
	case PushOff, Full:
		return http.StatusServiceUnavailable
	}
	return http.StatusUnprocessableEntity
}

// Limited is a client address over its share of reminders (HTTP 429): it may
// try again after Wait.
type Limited struct{ Wait time.Duration }

func (Limited) Error() string { return "reminders: too many from one address" }

// pushHosts are the browsers' push services. The service posts to no other
// host: an endpoint comes from the client.
var pushHosts = []string{"fcm.googleapis.com", "updates.push.services.mozilla.com", "*.push.apple.com", "*.notify.windows.com"}

// hostAllowed is whether endpoint is an https URL on one of hosts: a name, or
// "*.name" for anything under it, on the default port unless the entry has one.
func hostAllowed(endpoint string, hosts []string) bool {
	u, err := url.Parse(endpoint)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Hostname() == "" {
		return false
	}
	host := strings.ToLower(strings.TrimSuffix(u.Host, ":443"))
	for _, h := range hosts {
		if h == host {
			return true
		}
		if under, ok := strings.CutPrefix(h, "*"); ok && strings.HasPrefix(under, ".") && strings.HasSuffix(host, under) && len(host) > len(under) {
			return true
		}
	}
	return false
}

// wellFormed is whether endpoint looks like a push service's address: ASCII
// characters URLs use, and no query or fragment. Only Microsoft's service has a
// query, and it is one token. The path isn't checked further: push services call
// their addresses opaque and change them.
func wellFormed(endpoint string) bool {
	if endpoint == "" || len(endpoint) > maxEndpoint || !onlyURLChars(endpoint, "-._~%:/+=?") {
		return false
	}
	u, err := url.Parse(endpoint)
	if err != nil {
		return false
	}
	if !strings.Contains(endpoint, "?") {
		return true
	}
	token, ok := strings.CutPrefix(u.RawQuery, "token=")
	if !ok || token == "" || !onlyURLChars(token, "-._~%+/=") {
		return false
	}
	_, err = url.QueryUnescape(token)
	return err == nil && strings.HasSuffix(strings.ToLower(u.Hostname()), ".notify.windows.com")
}

func onlyURLChars(s, marks string) bool {
	for i := 0; i < len(s); i++ {
		c := s[i]
		if !('a' <= c && c <= 'z' || 'A' <= c && c <= 'Z' || '0' <= c && c <= '9' || strings.IndexByte(marks, c) >= 0) {
			return false
		}
	}
	return true
}

// ParseHosts reads PUSH_HOSTS: hosts allowed besides the browsers' push
// services, separated by commas.
func ParseHosts(v string) []string {
	var out []string
	for _, h := range strings.Split(v, ",") {
		if h = strings.ToLower(strings.TrimSpace(h)); h != "" {
			out = append(out, h)
		}
	}
	return out
}
