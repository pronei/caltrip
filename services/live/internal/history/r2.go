package history

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"
)

// R2 is a Store on a Cloudflare R2 bucket, through its S3 API: two requests,
// GetObject and PutObject, signed with AWS Signature Version 4 by hand (no
// SDK). Its errors name the operation, the object and the HTTP status, never
// the account, the bucket's address, a key, a signature or R2's error body
// (which echoes the string it expected to be signed).
type R2 struct {
	AccountID, Bucket, AccessKeyID, SecretAccessKey string
	// Endpoint overrides https://<account>.r2.cloudflarestorage.com, for tests.
	Endpoint string
	Client   *http.Client
	Now      func() time.Time
}

// maxObject is the most a day's object may be read as: it is a few KB.
const maxObject = 4 << 20

func (r *R2) endpoint() string {
	if r.Endpoint != "" {
		return strings.TrimRight(r.Endpoint, "/")
	}
	return "https://" + r.AccountID + ".r2.cloudflarestorage.com"
}

func (r *R2) client() *http.Client {
	if r.Client != nil {
		return r.Client
	}
	return &http.Client{Timeout: writeTimeout}
}

func (r *R2) Get(ctx context.Context, key string) ([]byte, error) {
	resp, err := r.do(ctx, http.MethodGet, key, nil)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == http.StatusNotFound:
		return nil, ErrNotFound
	case resp.StatusCode != http.StatusOK:
		return nil, fmt.Errorf("history: r2 get %s: HTTP %d", key, resp.StatusCode)
	}
	b, err := io.ReadAll(io.LimitReader(resp.Body, maxObject+1))
	if err != nil {
		return nil, fmt.Errorf("history: r2 get %s: reading the body failed", key)
	}
	if len(b) > maxObject {
		return nil, fmt.Errorf("history: r2 get %s: over %d bytes: %w", key, maxObject, ErrTooLarge)
	}
	return b, nil
}

func (r *R2) Put(ctx context.Context, key string, body []byte) error {
	resp, err := r.do(ctx, http.MethodPut, key, body)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10))
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("history: r2 put %s: HTTP %d", key, resp.StatusCode)
	}
	return nil
}

func (r *R2) do(ctx context.Context, method, key string, body []byte) (*http.Response, error) {
	u := r.endpoint() + "/" + pathEscape(r.Bucket) + "/" + pathEscape(key)
	req, err := http.NewRequestWithContext(ctx, method, u, bytes.NewReader(body))
	if err != nil {
		return nil, fmt.Errorf("history: r2 %s %s: bad request", strings.ToLower(method), key)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	now := time.Now
	if r.Now != nil {
		now = r.Now
	}
	sign(req, body, r.AccessKeyID, r.SecretAccessKey, "auto", now())
	resp, err := r.client().Do(req)
	if err != nil {
		return nil, fmt.Errorf("history: r2 %s %s: %s", strings.ToLower(method), key, r.reason(ctx, err))
	}
	return resp, nil
}

// reason says why a request failed without the URL (which holds the
// account) or anything the transport echoed of it.
func (r *R2) reason(ctx context.Context, err error) string {
	switch {
	case ctx.Err() != nil || errors.Is(err, context.DeadlineExceeded):
		return "timed out"
	case errors.Is(err, context.Canceled):
		return "cancelled"
	}
	var ue *url.Error
	if errors.As(err, &ue) && ue.Timeout() {
		return "timed out"
	}
	msg := err.Error()
	if errors.As(err, &ue) {
		msg = ue.Err.Error()
	}
	return "request failed: " + r.redact(msg)
}

// redact removes every configured value, and the endpoint's host, from s.
func (r *R2) redact(s string) string {
	host := r.endpoint()
	if u, err := url.Parse(host); err == nil {
		host = u.Host
	}
	for _, v := range []string{host, r.AccountID, r.Bucket, r.AccessKeyID, r.SecretAccessKey} {
		if len(v) >= 4 {
			s = strings.ReplaceAll(s, v, "…")
		}
	}
	return s
}

// pathEscape escapes each segment of an S3 object key as SigV4 expects:
// everything but unreserved characters, with "/" kept.
func pathEscape(s string) string {
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		c := s[i]
		if c == '/' || 'A' <= c && c <= 'Z' || 'a' <= c && c <= 'z' || '0' <= c && c <= '9' || c == '-' || c == '_' || c == '.' || c == '~' {
			b.WriteByte(c)
		} else {
			fmt.Fprintf(&b, "%%%02X", c)
		}
	}
	return b.String()
}

// sign adds AWS Signature Version 4 headers (x-amz-date,
// x-amz-content-sha256, Authorization) to req for the S3 service. It signs
// the host and every x-amz-*, content-type and range header.
func sign(req *http.Request, body []byte, keyID, secret, region string, at time.Time) {
	at = at.UTC()
	amzDate := at.Format("20060102T150405Z")
	date := at.Format("20060102")
	sum := sha256.Sum256(body)
	payload := hex.EncodeToString(sum[:])
	req.Header.Set("x-amz-date", amzDate)
	req.Header.Set("x-amz-content-sha256", payload)

	host := req.Host
	if host == "" {
		host = req.URL.Host
	}
	headers := map[string]string{"host": host}
	for name, vs := range req.Header {
		n := strings.ToLower(name)
		if strings.HasPrefix(n, "x-amz-") || n == "content-type" || n == "range" {
			headers[n] = strings.TrimSpace(strings.Join(vs, ","))
		}
	}
	names := make([]string, 0, len(headers))
	for n := range headers {
		names = append(names, n)
	}
	sort.Strings(names)
	var canonHeaders strings.Builder
	for _, n := range names {
		canonHeaders.WriteString(n + ":" + headers[n] + "\n")
	}
	signed := strings.Join(names, ";")
	path := req.URL.EscapedPath()
	if path == "" {
		path = "/"
	}
	canonical := strings.Join([]string{req.Method, path, canonicalQuery(req.URL.Query()), canonHeaders.String(), signed, payload}, "\n")
	scope := date + "/" + region + "/s3/aws4_request"
	ch := sha256.Sum256([]byte(canonical))
	toSign := "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" + hex.EncodeToString(ch[:])
	k := hmacSHA256([]byte("AWS4"+secret), date)
	k = hmacSHA256(k, region)
	k = hmacSHA256(k, "s3")
	k = hmacSHA256(k, "aws4_request")
	sig := hex.EncodeToString(hmacSHA256(k, toSign))
	req.Header.Set("Authorization", "AWS4-HMAC-SHA256 Credential="+keyID+"/"+scope+", SignedHeaders="+signed+", Signature="+sig)
}

func canonicalQuery(q url.Values) string {
	keys := make([]string, 0, len(q))
	for k := range q {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var parts []string
	for _, k := range keys {
		vs := append([]string(nil), q[k]...)
		sort.Strings(vs)
		for _, v := range vs {
			parts = append(parts, pathEscape(k)+"="+strings.ReplaceAll(pathEscape(v), "/", "%2F"))
		}
	}
	return strings.Join(parts, "&")
}

func hmacSHA256(key []byte, s string) []byte {
	h := hmac.New(sha256.New, key)
	h.Write([]byte(s))
	return h.Sum(nil)
}
