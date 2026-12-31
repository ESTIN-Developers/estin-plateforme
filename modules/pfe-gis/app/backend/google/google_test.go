package google

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"

	"gis-estin/pfe/pfe"
)

// sign makes an ID token the way Google does (RS256).
func sign(t *testing.T, key *rsa.PrivateKey, claims map[string]any) string {
	t.Helper()
	body, _ := json.Marshal(claims)
	b64 := base64.RawURLEncoding.EncodeToString
	text := b64([]byte(`{"alg":"RS256","typ":"JWT"}`)) + "." + b64(body)
	hash := sha256.Sum256([]byte(text))
	sig, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, hash[:])
	if err != nil {
		t.Fatal(err)
	}
	return text + "." + b64(sig)
}

func TestVerifier(t *testing.T) {
	newKey := func() *rsa.PrivateKey {
		k, err := rsa.GenerateKey(rand.Reader, 2048)
		if err != nil {
			t.Fatal(err)
		}
		return k
	}
	google, stranger := newKey(), newKey()
	v := newVerifier("our-client", &oidc.StaticKeySet{PublicKeys: []crypto.PublicKey{google.Public()}})
	token := func(key *rsa.PrivateKey, change map[string]any) string {
		claims := map[string]any{"iss": "https://accounts.google.com", "aud": "our-client", "sub": "1", "email": "x.test@estin.dz",
			"email_verified": true, "hd": "estin.dz", "exp": time.Now().Add(time.Hour).Unix()}
		for k, value := range change {
			claims[k] = value
		}
		return sign(t, key, claims)
	}

	if email, err := v.Email(context.Background(), token(google, nil)); err != nil || email != "x.test@estin.dz" {
		t.Fatalf("a school account must be accepted, got %q, %v", email, err)
	}
	for name, c := range map[string]struct {
		token     string
		notSchool bool
	}{
		"personal Gmail account":             {token(google, map[string]any{"hd": nil, "email": "x@gmail.com"}), true},
		"other organisation":                 {token(google, map[string]any{"hd": "other.dz"}), true},
		"school address on a personal login": {token(google, map[string]any{"hd": nil}), true},
		"address not verified":               {token(google, map[string]any{"email_verified": false}), true},
		"token made for another site":        {token(google, map[string]any{"aud": "other-client"}), false},
		"expired token":                      {token(google, map[string]any{"exp": time.Now().Add(-time.Minute).Unix()}), false},
		"wrong issuer":                       {token(google, map[string]any{"iss": "https://evil.example"}), false},
		"signed by someone else":             {token(stranger, nil), false},
		"not a token":                        {"abc", false},
	} {
		t.Run(name, func(t *testing.T) {
			email, err := v.Email(context.Background(), c.token)
			if err == nil || email != "" || errors.Is(err, ErrNotSchoolAccount) != c.notSchool {
				t.Errorf("got %q, %v", email, err)
			}
		})
	}
}

func TestLoad(t *testing.T) {
	load := func(content string) (*Config, error) {
		path := filepath.Join(t.TempDir(), "google.json")
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
		return Load(path)
	}
	if c, err := Load(filepath.Join(t.TempDir(), "none.json")); c != nil || err != nil {
		t.Errorf("no file: got %v, %v", c, err)
	}
	if c, err := Load("../google.example.json"); c != nil || err != nil {
		t.Errorf("the example has no client ID, so Google stays off: got %v, %v", c, err)
	}
	c, err := load("\ufeff" + `{"clientId": "id", "users": [{"email": " S.One@estin.dz", "name": "S One", "roles": ["student", "administrator"], "studentId": "7", "group": "G1"}, {"email": "t@estin.dz", "name": "T", "roles": ["teacher", "student"], "demo": true}]}`)
	want := pfe.User{ID: "s.one@estin.dz:student", Email: "s.one@estin.dz", Name: "S One", Role: pfe.RoleStudent, StudentID: "7", Group: "G1"}
	if err != nil || c.ClientID != "id" || len(c.Users) != 4 || c.Users[0] != want || c.Users[1].Role != pfe.RoleAdmin || c.Users[1].StudentID != "" || len(c.Demo) != 1 || c.Demo[0].ID != "t@estin.dz:teacher" {
		t.Errorf("got %+v, %v", c, err)
	}
	if c, err := Load("\n" + `{"clientId": "id", "users": [{"email": "t@estin.dz", "name": "T", "roles": ["teacher"]}]}`); err != nil || c.ClientID != "id" || len(c.Users) != 1 {
		t.Errorf("the content instead of a path: got %+v, %v", c, err)
	}
	if _, err := Load(`{"clientId":"id","users":[{"email":"a@estin.dz","name":"Someone"}]}`); err == nil || strings.Contains(err.Error(), "Someone") {
		t.Errorf("must be refused, without the list in the message: got %v", err)
	}
	for _, bad := range []string{`{`, `{"clientId":"id","users":[{"email":"a@gmail.com","name":"A","roles":["student"]}]}`, `{"clientId":"id","users":[{"email":"a@estin.dz","name":"A","roles":["boss"]}]}`, `{"clientId":"id","users":[{"email":"a@estin.dz","name":"A"}]}`, `{"clientId":"id","users":[{"email":"a@estin.dz","name":"A","roles":["student","student"]}]}`} {
		if _, err := load(bad); err == nil {
			t.Errorf("%s must be refused", bad)
		}
	}
}
