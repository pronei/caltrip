package webpush

import (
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
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func un64(t *testing.T, s string) []byte {
	t.Helper()
	b, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// RFC 8291, Appendix A: the published example, byte for byte.
func TestEncryptMatchesRFC8291AppendixA(t *testing.T) {
	const want = "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN"
	as, err := ecdh.P256().NewPrivateKey(un64(t, "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"))
	if err != nil {
		t.Fatal(err)
	}
	ua, auth, err := Subscription{
		P256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
		Auth:   "BTBZMqHH6r4Tts7J_aSIgg",
	}.keys()
	if err != nil {
		t.Fatal(err)
	}
	got, err := encrypt([]byte("When I grow up, I want to be a watermelon"), ua, auth, as, un64(t, "DGv6ra1nlYgDCS1FRnbzlw"))
	if err != nil {
		t.Fatal(err)
	}
	if g := base64.RawURLEncoding.EncodeToString(got); g != want {
		t.Errorf("message = %s\nwant      %s", g, want)
	}
}

// browser is a subscription with its private half.
type browser struct {
	key  *ecdh.PrivateKey
	auth []byte
}

func newBrowser(t *testing.T) (browser, Subscription) {
	t.Helper()
	k, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	b := browser{key: k, auth: make([]byte, 16)}
	rand.Read(b.auth)
	enc := base64.RawURLEncoding
	return b, Subscription{P256dh: enc.EncodeToString(k.PublicKey().Bytes()), Auth: enc.EncodeToString(b.auth)}
}

func (b browser) open(t *testing.T, msg []byte) string {
	t.Helper()
	salt, asPub := msg[:16], msg[21:86]
	as, err := ecdh.P256().NewPublicKey(asPub)
	if err != nil {
		t.Fatal(err)
	}
	secret, _ := b.key.ECDH(as)
	ikm, _ := hkdf.Key(sha256.New, secret, b.auth, "WebPush: info\x00"+string(b.key.PublicKey().Bytes())+string(asPub), 32)
	cek, _ := hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: aes128gcm\x00", 16)
	nonce, _ := hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: nonce\x00", 12)
	block, _ := aes.NewCipher(cek)
	gcm, _ := cipher.NewGCM(block)
	plain, err := gcm.Open(nil, nonce, msg[86:], nil)
	if err != nil {
		t.Fatal(err)
	}
	if plain[len(plain)-1] != 2 {
		t.Fatalf("last record's delimiter is %d", plain[len(plain)-1])
	}
	return string(plain[:len(plain)-1])
}

func TestCheckKeys(t *testing.T) {
	_, good := newBrowser(t)
	if err := good.CheckKeys(); err != nil {
		t.Error(err)
	}
	padded := Subscription{P256dh: good.P256dh + "=", Auth: good.Auth + "=="}
	if err := padded.CheckKeys(); err != nil {
		t.Error("padded base64url refused:", err)
	}
	messy := Subscription{P256dh: good.P256dh[:9] + "\n\n" + good.P256dh[9:] + "=", Auth: good.Auth + "=="}
	if got, err := messy.Strict(); err != nil || got != good {
		t.Errorf("Strict = %+v, %v", got, err)
	}
	point := un64(t, good.P256dh)
	compressed := base64.RawURLEncoding.EncodeToString(append([]byte{2 + point[64]&1}, point[1:33]...))
	offCurve := base64.RawURLEncoding.EncodeToString(append(append([]byte{}, point[:64]...), point[64]^1))
	for _, bad := range []Subscription{{P256dh: compressed, Auth: good.Auth}, {P256dh: offCurve, Auth: good.Auth}, {P256dh: good.P256dh, Auth: good.Auth + "AA"}, {}, {P256dh: good.P256dh}, {Auth: good.Auth}, {P256dh: good.P256dh, Auth: "AAAA"},
		{P256dh: base64.RawURLEncoding.EncodeToString(make([]byte, 65)), Auth: good.Auth}, {P256dh: "!!", Auth: good.Auth}} {
		if bad.CheckKeys() == nil {
			t.Errorf("accepted %+v", bad)
		}
	}
	if _, err := Encrypt(make([]byte, MaxPayload+1), good); err == nil {
		t.Error("a payload past one record was accepted")
	}
	if b, err := Encrypt(make([]byte, MaxPayload), good); err != nil || len(b) != recordSize {
		t.Errorf("the longest payload: %d bytes, %v", len(b), err)
	}
}

func verify(t *testing.T, tok, public string) map[string]any {
	t.Helper()
	parts := strings.Split(tok, ".")
	if len(parts) != 3 {
		t.Fatalf("token has %d parts", len(parts))
	}
	if h := string(un64(t, parts[0])); h != `{"typ":"JWT","alg":"ES256"}` {
		t.Errorf("header = %s", h)
	}
	pub, err := ecdsa.ParseUncompressedPublicKey(elliptic.P256(), un64(t, public))
	if err != nil {
		t.Fatal(err)
	}
	sig := un64(t, parts[2])
	if len(sig) != 64 {
		t.Fatalf("signature is %d bytes, want 64 (r and s)", len(sig))
	}
	sum := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	if !ecdsa.Verify(pub, sum[:], new(big.Int).SetBytes(sig[:32]), new(big.Int).SetBytes(sig[32:])) {
		t.Error("the signature doesn't verify with the public key")
	}
	var claims map[string]any
	if err := json.Unmarshal(un64(t, parts[1]), &claims); err != nil {
		t.Fatal(err)
	}
	return claims
}

func TestTokenVerifies(t *testing.T) {
	k, err := Generate()
	if err != nil {
		t.Fatal(err)
	}
	exp := time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)
	// Many, because a short r or s must keep its leading zeros.
	for range 300 {
		tok, err := k.Token("https://push.example.net", "https://caltrip.pages.dev", exp)
		if err != nil {
			t.Fatal(err)
		}
		c := verify(t, tok, k.Public())
		if c["aud"] != "https://push.example.net" || c["sub"] != "https://caltrip.pages.dev" || c["exp"] != float64(exp.Unix()) {
			t.Fatalf("claims = %v", c)
		}
	}
}

func TestParseKeys(t *testing.T) {
	k, _ := Generate()
	other, _ := Generate()
	private, err := k.Private()
	if err != nil {
		t.Fatal(err)
	}
	again, err := ParseKeys(k.Public(), private)
	if err != nil {
		t.Fatal(err)
	}
	if again.Public() != k.Public() || len(un64(t, k.Public())) != 65 || len(un64(t, private)) != 32 {
		t.Error("the pair didn't survive the round trip")
	}
	for _, c := range [][2]string{{other.Public(), private}, {"", private}, {k.Public(), ""}, {k.Public(), "??"}, {k.Public(), private[:20]}} {
		_, err := ParseKeys(c[0], c[1])
		if err == nil {
			t.Error("a bad pair was accepted")
		} else if strings.Contains(err.Error(), private[:12]) {
			t.Error("the error holds the key")
		}
	}
	for _, f := range []string{"%v", "%+v", "%#v", "%s"} {
		if s := fmt.Sprintf(f, k); s != "VAPID keys (not shown)" {
			t.Errorf("%s prints the keys", f)
		}
	}
}

func TestSend(t *testing.T) {
	b, sub := newBrowser(t)
	k, _ := Generate()
	status := http.StatusCreated
	var hits int
	var tokens []string
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		body, _ := io.ReadAll(r.Body)
		if got := b.open(t, body); got != "hello" {
			t.Errorf("payload = %q", got)
		}
		h := r.Header
		if h.Get("TTL") != "720" || h.Get("Urgency") != "high" || h.Get("Topic") != "abc" || h.Get("Content-Encoding") != "aes128gcm" {
			t.Errorf("headers = %v", h)
		}
		tok, key, ok := strings.Cut(strings.TrimPrefix(h.Get("Authorization"), "vapid t="), ", k=")
		if !ok || key != k.Public() {
			t.Error("Authorization isn't a vapid token with our key")
		}
		tokens = append(tokens, tok)
		if c := verify(t, tok, key); c["aud"] != "https://"+r.Host {
			t.Errorf("aud = %v, want the push service's origin", c["aud"])
		}
		if status == http.StatusFound {
			w.Header().Set("Location", "/elsewhere")
		}
		w.WriteHeader(status)
	}))
	defer srv.Close()
	now := time.Date(2026, 12, 28, 0, 0, 0, 0, time.UTC)
	s := &Sender{Keys: k, Subject: "https://caltrip.pages.dev", Client: srv.Client(), Now: func() time.Time { return now }}
	sub.Endpoint = srv.URL + "/sub/secret-path"
	send := func(want int) {
		t.Helper()
		got, err := s.Send(context.Background(), sub, Message{Payload: []byte("hello"), TTL: 12 * time.Minute, Urgency: "high", Topic: "abc"})
		if err != nil || got != want {
			t.Errorf("Send = %d, %v; want %d", got, err, want)
		}
	}
	send(201)
	send(201)
	if tokens[0] != tokens[1] {
		t.Error("the token wasn't used again")
	}
	now = now.Add(7 * time.Hour)
	send(201)
	if tokens[2] == tokens[1] {
		t.Error("an old token was used again")
	}
	status = http.StatusForbidden
	send(403)
	send(403)
	if tokens[4] == tokens[3] {
		t.Error("a refused token was used again")
	}
	status, hits = http.StatusFound, 0
	send(302)
	if hits != 1 {
		t.Error("a redirect was followed")
	}
	srv.Close()
	_, err := s.Send(context.Background(), sub, Message{Payload: []byte("hello")})
	if err == nil || strings.Contains(err.Error(), "secret-path") || strings.Contains(err.Error(), "127.0.0.1") {
		t.Errorf("with the push service gone: %v", err)
	}
}
