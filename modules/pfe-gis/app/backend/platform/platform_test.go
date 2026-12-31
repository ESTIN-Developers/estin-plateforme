package platform

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"math/big"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"testing"
	"time"

	"gis-estin/pfe/pfe"
)

var b64 = base64.RawURLEncoding.EncodeToString

// keycloak is a small sign-in server. It accepts the code "good" with the right
// verifier; the tests change its tokens.
type keycloak struct {
	*httptest.Server
	key                    *rsa.PrivateKey // publishes this one
	signer                 *rsa.PrivateKey // signs with this one
	challenge, nonce       string
	changeID, changeAccess map[string]any
	exchanges              int
}

func newKeycloak(t *testing.T) *keycloak {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	k := &keycloak{key: key, signer: key}
	mux := http.NewServeMux()
	answer := func(w http.ResponseWriter, v any) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(v)
	}
	mux.HandleFunc("GET /realms/estin/.well-known/openid-configuration", func(w http.ResponseWriter, _ *http.Request) {
		answer(w, map[string]any{"issuer": k.issuer(), "authorization_endpoint": k.issuer() + "/auth", "token_endpoint": k.issuer() + "/token",
			"jwks_uri": k.issuer() + "/certs", "id_token_signing_alg_values_supported": []string{"RS256"}})
	})
	mux.HandleFunc("GET /realms/estin/certs", func(w http.ResponseWriter, _ *http.Request) {
		answer(w, map[string]any{"keys": []any{map[string]any{"kty": "RSA", "alg": "RS256", "use": "sig", "kid": "k",
			"n": b64(k.key.N.Bytes()), "e": b64(big.NewInt(int64(k.key.E)).Bytes())}}})
	})
	mux.HandleFunc("POST /realms/estin/token", func(w http.ResponseWriter, r *http.Request) {
		k.exchanges++
		proof := sha256.Sum256([]byte(r.FormValue("code_verifier")))
		if r.FormValue("code") != "good" || r.FormValue("client_id") != "pfe-gis" || r.FormValue("client_secret") != "" ||
			b64(proof[:]) != k.challenge || r.FormValue("redirect_uri") != "https://pfe.example"+ReturnPath {
			w.WriteHeader(http.StatusBadRequest)
			answer(w, map[string]any{"error": "invalid_grant"})
			return
		}
		answer(w, map[string]any{"token_type": "Bearer", "expires_in": 300,
			"id_token": k.token(t, map[string]any{"aud": "pfe-gis", "typ": "ID", "nonce": k.nonce}, k.changeID),
			"access_token": k.token(t, map[string]any{"aud": []string{"estin-api", "account"}, "typ": "Bearer", "email": "ens-0009@estin.dz",
				"roles": []string{"teacher", "department-head", "something-new"}}, k.changeAccess)})
	})
	k.Server = httptest.NewServer(mux)
	t.Cleanup(k.Close)
	return k
}

func (k *keycloak) issuer() string { return k.URL + "/realms/estin" }

func (k *keycloak) token(t *testing.T, claims, change map[string]any) string {
	all := map[string]any{"iss": k.issuer(), "sub": "1", "iat": time.Now().Unix(), "exp": time.Now().Add(5 * time.Minute).Unix()}
	for _, m := range []map[string]any{claims, change} {
		for name, value := range m {
			all[name] = value
		}
	}
	body, _ := json.Marshal(all)
	text := b64([]byte(`{"alg":"RS256","typ":"JWT","kid":"k"}`)) + "." + b64(body)
	hash := sha256.Sum256([]byte(text))
	sig, err := rsa.SignPKCS1v15(rand.Reader, k.signer, crypto.SHA256, hash[:])
	if err != nil {
		t.Error(err)
	}
	return text + "." + b64(sig)
}

// begin starts a sign-in, and gives the server what the browser would bring.
func (k *keycloak) begin(t *testing.T, c *Client, silent bool) (string, url.Values) {
	t.Helper()
	state, address, err := c.Start(silent)
	if err != nil {
		t.Fatal(err)
	}
	u, _ := url.Parse(address)
	q := u.Query()
	k.challenge, k.nonce = q.Get("code_challenge"), q.Get("nonce")
	if q.Get("state") != state {
		t.Fatalf("state %q in %s", state, address)
	}
	return state, q
}

func TestSignIn(t *testing.T) {
	k := newKeycloak(t)
	c, err := New(k.issuer()+"/", "pfe-gis", "https://pfe.example/")
	if err != nil {
		t.Fatal(err)
	}
	state, q := k.begin(t, c, false)
	if q.Get("code_challenge_method") != "S256" || q.Get("prompt") != "" || q.Get("redirect_uri") != "https://pfe.example/sign-in/platform" {
		t.Errorf("the address: %v", q)
	}
	p, err := c.Finish(context.Background(), state, "good")
	if err != nil || p.Email != "ens-0009@estin.dz" || !slices.Contains(p.Roles, pfe.RoleTeacher) || slices.Contains(p.Roles, pfe.RoleAdmin) {
		t.Fatalf("got %+v, %v", p, err)
	}
	if _, err := c.Finish(context.Background(), state, "good"); !errors.Is(err, ErrExpired) || k.exchanges != 1 {
		t.Errorf("used twice: %v, %d exchanges", err, k.exchanges)
	}
	if _, q := k.begin(t, c, true); q.Get("prompt") != "none" {
		t.Errorf("a silent sign-in must never show a page: %v", q)
	}
}

func TestRefused(t *testing.T) {
	k := newKeycloak(t)
	c, err := New(k.issuer(), "pfe-gis", "https://pfe.example")
	if err != nil {
		t.Fatal(err)
	}
	stranger, _ := rsa.GenerateKey(rand.Reader, 2048)
	past := time.Now().Add(-time.Hour).Unix()
	for name, prepare := range map[string]func(){
		"signed by someone else":            func() { k.signer = stranger },
		"ID token for another site":         func() { k.changeID = map[string]any{"aud": "estin-shell"} },
		"ID token of another sign-in":       func() { k.changeID = map[string]any{"nonce": "old"} },
		"expired ID token":                  func() { k.changeID = map[string]any{"exp": past} },
		"another server":                    func() { k.changeID = map[string]any{"iss": "https://evil.example"} },
		"access token for something else":   func() { k.changeAccess = map[string]any{"aud": "account"} },
		"expired access token":              func() { k.changeAccess = map[string]any{"exp": past} },
		"another type of token":             func() { k.changeAccess = map[string]any{"typ": "Refresh"} },
		"no address":                        func() { k.changeAccess = map[string]any{"email": ""} },
		"the verifier of another challenge": func() { k.challenge = "x" },
	} {
		t.Run(name, func(t *testing.T) {
			k.signer, k.changeID, k.changeAccess = k.key, nil, nil
			state, _ := k.begin(t, c, false)
			prepare()
			if p, err := c.Finish(context.Background(), state, "good"); err == nil || p.Email != "" {
				t.Errorf("accepted %+v", p)
			}
		})
	}
	k.signer, k.changeID, k.changeAccess = k.key, nil, nil
	state, _ := k.begin(t, c, false)
	if _, err := c.Finish(context.Background(), state, "bad"); err == nil {
		t.Error("a false code was accepted")
	}
	state, _ = k.begin(t, c, false)
	l := c.logins[state]
	l.expires = time.Now().Add(-time.Second)
	c.logins[state] = l
	if _, err := c.Finish(context.Background(), state, "good"); !errors.Is(err, ErrExpired) {
		t.Errorf("too old: %v", err)
	}
}

func TestPlatformDown(t *testing.T) {
	k := newKeycloak(t)
	c, err := New(k.issuer(), "pfe-gis", "https://pfe.example")
	if err != nil {
		t.Fatal(err)
	}
	working := c.issuer
	c.issuer = "http://127.0.0.1:1/realms/estin"
	if _, _, err := c.Start(false); err == nil {
		t.Error("a sign-in began without the platform")
	}
	c.issuer = working
	if _, _, err := c.Start(false); err != nil {
		t.Errorf("must work again when the platform is back: %v", err)
	}
}

func TestAddresses(t *testing.T) {
	for issuer, ok := range map[string]bool{
		"https://auth.estin.example/realms/estin": true, "http://localhost:8080/realms/estin": true, "http://127.0.0.1:8080/realms/estin": true,
		"http://auth.estin.example/realms/estin": false, "auth.estin.example": false, "": false,
	} {
		if _, err := New(issuer, "pfe-gis", "https://pfe.example"); (err == nil) != ok {
			t.Errorf("%q: %v", issuer, err)
		}
	}
}
