package history

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

// The signer against AWS's own worked example: "Example: GET Object" in
// Amazon S3's "Signature Calculations for the Authorization Header"
// (sigv4-header-based-auth), whose credentials are AWS's published examples.
func TestSignMatchesAWSExample(t *testing.T) {
	req, _ := http.NewRequest(http.MethodGet, "https://examplebucket.s3.amazonaws.com/test.txt", nil)
	req.Header.Set("Range", "bytes=0-9")
	sign(req, nil, "AKIAIOSFODNN7EXAMPLE", "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "us-east-1", time.Date(2013, 5, 24, 0, 0, 0, 0, time.UTC))
	want := "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, " +
		"SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, " +
		"Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41"
	if got := req.Header.Get("Authorization"); got != want {
		t.Errorf("Authorization =\n %s\nwant\n %s", got, want)
	}
}

// Made-up credentials for the tests below: none is a real account or key.
const (
	testAccount = "acct0123456789abcdef"
	testKeyID   = "KEYID0123456789TEST"
	testSecret  = "SECRETsecretSECRETsecret0123456789/+"
)

// fakeR2 is an S3-ish server that checks each request's signature with the
// test secret, keeps objects, and can be told to refuse with R2's error body,
// which echoes what it expected to be signed.
type fakeR2 struct {
	mu      sync.Mutex
	objects map[string][]byte
	refuse  bool
}

func (f *fakeR2) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	check := r.Clone(r.Context())
	check.Header = r.Header.Clone()
	check.URL.Host = r.Host
	at, _ := time.Parse("20060102T150405Z", r.Header.Get("x-amz-date"))
	got := r.Header.Get("Authorization")
	sign(check, body, testKeyID, testSecret, "auto", at)
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.refuse || got != check.Header.Get("Authorization") {
		w.WriteHeader(http.StatusForbidden)
		io.WriteString(w, `<?xml version="1.0" encoding="UTF-8"?><Error><Code>SignatureDoesNotMatch</Code>`+
			`<AWSAccessKeyId>`+testKeyID+`</AWSAccessKeyId><StringToSign>AWS4-HMAC-SHA256 `+got+`</StringToSign>`+
			`<SignatureProvided>`+got+`</SignatureProvided></Error>`)
		return
	}
	switch r.Method {
	case http.MethodPut:
		f.objects[r.URL.Path] = body
	case http.MethodGet:
		b, ok := f.objects[r.URL.Path]
		if !ok {
			w.WriteHeader(http.StatusNotFound)
			io.WriteString(w, `<Error><Code>NoSuchKey</Code></Error>`)
			return
		}
		w.Write(b)
	}
}

func testR2(t *testing.T) (*R2, *fakeR2) {
	f := &fakeR2{objects: map[string][]byte{}}
	srv := httptest.NewServer(f)
	t.Cleanup(srv.Close)
	return &R2{AccountID: testAccount, Bucket: "caltrip-history", AccessKeyID: testKeyID, SecretAccessKey: testSecret, Endpoint: srv.URL}, f
}

func TestR2PutThenGet(t *testing.T) {
	r, f := testR2(t)
	ctx := context.Background()
	if _, err := r.Get(ctx, "days/2026-12-08.json"); err != ErrNotFound {
		t.Fatalf("get before put: %v, want ErrNotFound", err)
	}
	if err := r.Put(ctx, "days/2026-12-08.json", []byte(`{"date":"2026-12-08"}`)); err != nil {
		t.Fatal(err)
	}
	if _, ok := f.objects["/caltrip-history/days/2026-12-08.json"]; !ok {
		t.Fatalf("objects = %v", f.objects)
	}
	b, err := r.Get(ctx, "days/2026-12-08.json")
	if err != nil || string(b) != `{"date":"2026-12-08"}` {
		t.Fatalf("get = %q, %v", b, err)
	}
}

func leaks(s string) []string {
	var out []string
	for _, v := range []string{testAccount, testKeyID, testSecret, "Signature", "StringToSign", "AWS4-HMAC", "r2.cloudflarestorage.com", "X-Amz"} {
		if strings.Contains(s, v) {
			out = append(out, v)
		}
	}
	return out
}

func TestR2ErrorsHoldNoSecret(t *testing.T) {
	r, f := testR2(t)
	f.refuse = true
	err := r.Put(context.Background(), "days/2026-12-08.json", []byte(`{}`))
	if err == nil {
		t.Fatal("a refused put succeeded")
	}
	if l := leaks(err.Error()); len(l) > 0 {
		t.Errorf("error %q holds %v", err, l)
	}
	if !strings.Contains(err.Error(), "HTTP 403") {
		t.Errorf("error %q doesn't say the status", err)
	}

	// The real endpoint's host carries the account; a request that never
	// connects mustn't echo it.
	r.Endpoint = ""
	r.Client = &http.Client{Transport: &http.Transport{DialContext: func(context.Context, string, string) (net.Conn, error) {
		return nil, errors.New("dial tcp: lookup " + testAccount + ".r2.cloudflarestorage.com: no such host")
	}}}
	_, err = r.Get(context.Background(), "days/2026-12-08.json")
	if err == nil {
		t.Fatal("a get that can't connect succeeded")
	}
	if l := leaks(err.Error()); len(l) > 0 {
		t.Errorf("error %q holds %v", err, l)
	}
}

func TestR2TimesOut(t *testing.T) {
	block := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { <-block }))
	t.Cleanup(func() { close(block); srv.Close() })
	r := &R2{AccountID: testAccount, Bucket: "b", AccessKeyID: testKeyID, SecretAccessKey: testSecret, Endpoint: srv.URL}
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	err := r.Put(ctx, "days/2026-12-08.json", []byte(`{}`))
	if err == nil || !strings.Contains(err.Error(), "timed out") || len(leaks(err.Error())) > 0 {
		t.Errorf("err = %v", err)
	}
}

// An object past the read limit says so, so its reader can tell it from a
// failure worth trying again.
func TestR2GetTooLarge(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Write(make([]byte, maxObject+1))
	}))
	defer srv.Close()
	r := &R2{AccountID: "account", Bucket: "bucket", AccessKeyID: "key-id", SecretAccessKey: "secret", Endpoint: srv.URL}
	if _, err := r.Get(context.Background(), "push/reminders.json"); !errors.Is(err, ErrTooLarge) {
		t.Errorf("err = %v", err)
	}
}
