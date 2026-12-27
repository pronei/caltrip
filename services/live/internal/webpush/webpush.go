// Package webpush sends Web Push messages with the standard library alone: the
// aes128gcm message encryption of RFC 8291 and the VAPID token (ES256) of
// RFC 8292. Its errors never carry a key, a token or an endpoint: an endpoint
// is a rider's address.
package webpush

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	recordSize = 4096
	// MaxPayload is the longest payload that fits one record: what push
	// services accept (RFC 8291, section 4).
	MaxPayload = recordSize - 16 - 1 - headerLen
	headerLen  = 16 + 4 + 1 + 65
	// tokenLife is a VAPID token's life; RFC 8292 allows at most 24 hours. A
	// token is used again until half of it has gone.
	tokenLife = 12 * time.Hour
	// sendTimeout bounds one message.
	sendTimeout = 10 * time.Second
)

// Subscription is what a browser's PushSubscription gives: where to send, and
// its P-256 point and secret, both base64url.
type Subscription struct {
	Endpoint string
	P256dh   string
	Auth     string
}

func decode64(s string) ([]byte, error) {
	return base64.RawURLEncoding.DecodeString(strings.TrimRight(s, "="))
}

func (s Subscription) keys() (*ecdh.PublicKey, []byte, error) {
	point, err := decode64(s.P256dh)
	if err != nil {
		return nil, nil, errors.New("webpush: p256dh isn't base64url")
	}
	pub, err := ecdh.P256().NewPublicKey(point)
	if err != nil {
		return nil, nil, errors.New("webpush: p256dh isn't a P-256 point")
	}
	auth, err := decode64(s.Auth)
	if err != nil || len(auth) != 16 {
		return nil, nil, errors.New("webpush: auth isn't 16 bytes of base64url")
	}
	return pub, auth, nil
}

// Strict is s with its keys written one way (base64url, no padding), so that
// what is stored is exactly the 65-byte point and the 16-byte secret.
func (s Subscription) Strict() (Subscription, error) {
	pub, auth, err := s.keys()
	if err != nil {
		return Subscription{}, err
	}
	s.P256dh = base64.RawURLEncoding.EncodeToString(pub.Bytes())
	s.Auth = base64.RawURLEncoding.EncodeToString(auth)
	return s, nil
}

// CheckKeys is whether a message can be encrypted for s.
func (s Subscription) CheckKeys() error {
	_, _, err := s.keys()
	return err
}

// Encrypt is the body of a push message (Content-Encoding: aes128gcm).
func Encrypt(payload []byte, s Subscription) ([]byte, error) {
	ua, auth, err := s.keys()
	if err != nil {
		return nil, err
	}
	as, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	salt := make([]byte, 16)
	rand.Read(salt)
	return encrypt(payload, ua, auth, as, salt)
}

// encrypt is RFC 8291, section 3.4, with the sender's one-time key and salt
// given, so the RFC's worked example can be checked.
func encrypt(payload []byte, ua *ecdh.PublicKey, auth []byte, as *ecdh.PrivateKey, salt []byte) ([]byte, error) {
	if len(payload) > MaxPayload {
		return nil, errors.New("webpush: payload too long")
	}
	secret, err := as.ECDH(ua)
	if err != nil {
		return nil, errors.New("webpush: key agreement failed")
	}
	asPub := as.PublicKey().Bytes()
	ikm, err := hkdf.Key(sha256.New, secret, auth, "WebPush: info\x00"+string(ua.Bytes())+string(asPub), 32)
	if err != nil {
		return nil, err
	}
	cek, err := hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: aes128gcm\x00", 16)
	if err != nil {
		return nil, err
	}
	nonce, err := hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: nonce\x00", 12)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(cek)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	out := make([]byte, 0, headerLen+len(payload)+1+gcm.Overhead())
	out = append(out, salt...)
	out = binary.BigEndian.AppendUint32(out, recordSize)
	out = append(out, byte(len(asPub)))
	out = append(out, asPub...)
	// 0x02 ends the last (and only) record.
	plain := append(append(make([]byte, 0, len(payload)+1), payload...), 2)
	return gcm.Seal(out, nonce, plain, nil), nil
}

// Keys is the server's VAPID pair. Printing one shows neither key.
type Keys struct {
	private *ecdsa.PrivateKey
	public  []byte
}

func newKeys(p *ecdsa.PrivateKey) (*Keys, error) {
	pub, err := p.PublicKey.Bytes()
	if err != nil {
		return nil, errors.New("webpush: bad VAPID key")
	}
	return &Keys{private: p, public: pub}, nil
}

// Generate makes a new pair.
func Generate() (*Keys, error) {
	p, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	return newKeys(p)
}

// ParseKeys reads a pair: the 65-byte point and the 32-byte scalar, base64url.
func ParseKeys(public, private string) (*Keys, error) {
	d, err := decode64(strings.TrimSpace(private))
	if err != nil {
		return nil, errors.New("the VAPID private key isn't base64url")
	}
	p, err := ecdsa.ParseRawPrivateKey(elliptic.P256(), d)
	if err != nil {
		return nil, errors.New("the VAPID private key isn't a 32-byte P-256 scalar")
	}
	k, err := newKeys(p)
	if err != nil {
		return nil, err
	}
	pub, err := decode64(strings.TrimSpace(public))
	if err != nil || !bytes.Equal(pub, k.public) {
		return nil, errors.New("the VAPID public key doesn't match the private key")
	}
	return k, nil
}

// Public is the application server key browsers subscribe with.
func (k *Keys) Public() string { return base64.RawURLEncoding.EncodeToString(k.public) }

// Private is the secret scalar, for cmd/vapidgen alone.
func (k *Keys) Private() (string, error) {
	d, err := k.private.Bytes()
	if err != nil {
		return "", errors.New("webpush: bad VAPID key")
	}
	return base64.RawURLEncoding.EncodeToString(d), nil
}

func (k *Keys) String() string   { return "VAPID keys (not shown)" }
func (k *Keys) GoString() string { return k.String() }

// Token is a VAPID token (a JWT signed with ES256) for one push service.
func (k *Keys) Token(audience, subject string, expires time.Time) (string, error) {
	claims, err := json.Marshal(struct {
		Aud string `json:"aud"`
		Exp int64  `json:"exp"`
		Sub string `json:"sub"`
	}{audience, expires.Unix(), subject})
	if err != nil {
		return "", err
	}
	enc := base64.RawURLEncoding
	signed := enc.EncodeToString([]byte(`{"typ":"JWT","alg":"ES256"}`)) + "." + enc.EncodeToString(claims)
	sum := sha256.Sum256([]byte(signed))
	r, s, err := ecdsa.Sign(rand.Reader, k.private, sum[:])
	if err != nil {
		return "", errors.New("webpush: signing failed")
	}
	sig := make([]byte, 64)
	r.FillBytes(sig[:32])
	s.FillBytes(sig[32:])
	return signed + "." + enc.EncodeToString(sig), nil
}

// Message is one push message's headers and payload.
type Message struct {
	Payload []byte
	TTL     time.Duration // how long the push service may hold it
	Urgency string
	Topic   string // a later message with the same topic replaces one not yet delivered
}

// Sender sends messages signed with one VAPID pair.
type Sender struct {
	Keys    *Keys
	Subject string // who to contact about the messages: an https or mailto URL
	Client  *http.Client
	// Now is the wall clock (tokens expire by it), even in a replay.
	Now func() time.Time

	mu     sync.Mutex
	tokens map[string]token
}

type token struct {
	value   string
	expires time.Time
}

func (s *Sender) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func (s *Sender) token(audience string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.now()
	if t, ok := s.tokens[audience]; ok && t.expires.Sub(now) > tokenLife/2 {
		return t.value, nil
	}
	t := token{expires: now.Add(tokenLife)}
	var err error
	if t.value, err = s.Keys.Token(audience, s.Subject, t.expires); err != nil {
		return "", err
	}
	if s.tokens == nil {
		s.tokens = map[string]token{}
	}
	s.tokens[audience] = t
	return t.value, nil
}

func (s *Sender) forget(audience string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.tokens, audience)
}

// Send posts one message and returns the push service's status. An error means
// there was no answer. Redirects aren't followed.
func (s *Sender) Send(ctx context.Context, sub Subscription, m Message) (int, error) {
	u, err := url.Parse(sub.Endpoint)
	if err != nil || u.Host == "" {
		return 0, errors.New("webpush: bad endpoint")
	}
	body, err := Encrypt(m.Payload, sub)
	if err != nil {
		return 0, err
	}
	audience := u.Scheme + "://" + u.Host
	t, err := s.token(audience)
	if err != nil {
		return 0, err
	}
	ctx, cancel := context.WithTimeout(ctx, sendTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, sub.Endpoint, bytes.NewReader(body))
	if err != nil {
		return 0, errors.New("webpush: bad endpoint")
	}
	req.Header.Set("Authorization", "vapid t="+t+", k="+s.Keys.Public())
	req.Header.Set("Content-Encoding", "aes128gcm")
	req.Header.Set("Content-Type", "application/octet-stream")
	req.Header.Set("TTL", strconv.Itoa(max(0, int(m.TTL/time.Second))))
	if m.Urgency != "" {
		req.Header.Set("Urgency", m.Urgency)
	}
	if m.Topic != "" {
		req.Header.Set("Topic", m.Topic)
	}
	client := http.Client{}
	if s.Client != nil {
		client = *s.Client
	}
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	resp, err := client.Do(req)
	if err != nil {
		// The transport's error holds the endpoint: say only what kind it was.
		var ue *url.Error
		if ctx.Err() != nil || errors.As(err, &ue) && ue.Timeout() {
			return 0, errors.New("the push service didn't answer in time")
		}
		return 0, errors.New("the push service couldn't be reached")
	}
	defer resp.Body.Close()
	io.Copy(io.Discard, io.LimitReader(resp.Body, 16<<10))
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		s.forget(audience) // sign afresh next time
	}
	return resp.StatusCode, nil
}
