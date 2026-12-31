// Package google checks "Sign in with Google" for school accounts, and reads
// its settings from a local file.
package google

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"slices"
	"strings"

	"github.com/coreos/go-oidc/v3/oidc"

	"gis-estin/pfe/pfe"
)

// Domain is the school's Google Workspace domain.
const Domain = "estin.dz"

// ErrNotSchoolAccount is returned for a real Google account of another domain.
var ErrNotSchoolAccount = errors.New("not an @" + Domain + " Google account")

// Verifier checks the ID token that Google gives to the browser.
type Verifier struct{ tokens *oidc.IDTokenVerifier }

// NewVerifier accepts only the tokens made for this client ID. Google's public
// keys are downloaded at the first sign-in, then kept.
func NewVerifier(clientID string) *Verifier {
	return newVerifier(clientID, oidc.NewRemoteKeySet(context.Background(), "https://www.googleapis.com/oauth2/v3/certs"))
}

func newVerifier(clientID string, keys oidc.KeySet) *Verifier {
	return &Verifier{oidc.NewVerifier("https://accounts.google.com", keys, &oidc.Config{ClientID: clientID})}
}

// Email returns the school address of the person who signed in. The signature,
// issuer, client ID and expiry are checked by go-oidc. The domain comes from
// the "hd" claim, which Google sets only for accounts managed by the school.
func (v *Verifier) Email(ctx context.Context, credential string) (string, error) {
	token, err := v.tokens.Verify(ctx, credential)
	if err != nil {
		return "", err
	}
	var claims struct {
		Email    string `json:"email"`
		Verified bool   `json:"email_verified"`
		Domain   string `json:"hd"`
	}
	if err := token.Claims(&claims); err != nil {
		return "", err
	}
	if !claims.Verified || claims.Domain != Domain {
		return "", ErrNotSchoolAccount
	}
	return claims.Email, nil
}

// Config is the content of the settings file (see google.example.json).
type Config struct {
	ClientID string
	Users    []pfe.User // one account for each role of each person
	Demo     []pfe.User // the first role of those who also have a demo button ("demo": true)
}

// Load reads the settings: source is the path of the file or, for a host where
// files cannot be added, its content. A missing file means that Google sign-in
// is off.
func Load(source string) (*Config, error) {
	data, path := []byte(source), "Google settings"
	if !strings.HasPrefix(strings.TrimLeft(source, "\ufeff \r\n\t"), "{") {
		var err error
		data, err = os.ReadFile(source)
		if errors.Is(err, os.ErrNotExist) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		path = source
	}
	var file struct {
		ClientID string `json:"clientId"`
		Users    []struct {
			Email, Name, StudentID, Program, Specialty, Group string
			Roles                                             []string
			Demo                                              bool
		}
	}
	data = []byte(strings.TrimPrefix(string(data), "\ufeff")) // added by some Windows editors
	if err := json.Unmarshal(data, &file); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	if file.ClientID == "" {
		return nil, nil // prepared, but not switched on yet
	}
	c := &Config{ClientID: file.ClientID}
	roles := map[string]pfe.Role{"administrator": pfe.RoleAdmin, "teacher": pfe.RoleTeacher, "student": pfe.RoleStudent}
	for _, u := range file.Users {
		email := strings.ToLower(strings.TrimSpace(u.Email))
		if len(u.Roles) == 0 || u.Name == "" || !strings.HasSuffix(email, "@"+Domain) {
			return nil, fmt.Errorf("%s: user %q needs a name, an @%s address, and at least one role", path, u.Email, Domain)
		}
		for i, name := range u.Roles {
			role, ok := roles[name]
			if !ok || slices.Contains(u.Roles[:i], name) {
				return nil, fmt.Errorf("%s: user %q: each role must be administrator, teacher or student, once", path, u.Email)
			}
			account := pfe.User{ID: email + ":" + name, Email: email, Name: u.Name, Role: role}
			if role == pfe.RoleStudent {
				account.StudentID, account.Program, account.Specialty, account.Group = u.StudentID, u.Program, u.Specialty, u.Group
			}
			c.Users = append(c.Users, account)
			if u.Demo && i == 0 {
				c.Demo = append(c.Demo, account)
			}
		}
	}
	return c, nil
}
