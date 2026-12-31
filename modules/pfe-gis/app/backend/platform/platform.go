// Package platform signs people in with their account of the ESTIN platform:
// its Keycloak server confirms who they are (OpenID Connect, code + PKCE).
package platform

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"

	"gis-estin/pfe/pfe"
)

const (
	// ReturnPath is the page of our front end where the platform sends the person back.
	ReturnPath = "/sign-in/platform"

	audience  = "estin-api"      // the platform's name for its applications, in every access token
	patience  = 10 * time.Minute // the time to type a password
	maxLogins = 10_000           // sign-ins in progress, so nobody can fill the memory
)

// ErrExpired is returned when a sign-in is unknown, too old or already used.
var ErrExpired = errors.New("unknown or expired sign-in")

// roles translates the roles of the platform. A head of department is also a teacher.
var roles = map[string]pfe.Role{
	"student": pfe.RoleStudent, "teacher": pfe.RoleTeacher, "department-head": pfe.RoleTeacher, "administration": pfe.RoleAdmin,
}

// Person is someone that the platform has confirmed.
type Person struct {
	Email string
	Roles []pfe.Role
}

// Client talks to the sign-in server of the platform.
type Client struct {
	issuer string
	http   *http.Client

	mu     sync.Mutex
	server *oidc.Provider // read at the first sign-in, so our site starts even if the platform is down
	oauth  oauth2.Config
	logins map[string]login // by state
}

type login struct {
	nonce, verifier string
	expires         time.Time
}

// New prepares the sign-in. issuer is the address of the Keycloak realm, id the
// name of our client there, and site the public address of our own site.
func New(issuer, id, site string) (*Client, error) {
	for name, address := range map[string]string{"PLATFORM_ISSUER": issuer, "SITE_URL": site} {
		u, err := url.Parse(address)
		if err != nil || u.Host == "" || (u.Scheme != "https" && !(u.Scheme == "http" && local(u.Hostname()))) {
			return nil, fmt.Errorf("%s: %q must be an https address (http only for this computer)", name, address)
		}
	}
	return &Client{
		issuer: strings.TrimRight(issuer, "/"),
		http:   &http.Client{Timeout: 10 * time.Second},
		oauth: oauth2.Config{ClientID: id, RedirectURL: strings.TrimRight(site, "/") + ReturnPath,
			Scopes: []string{oidc.ScopeOpenID, "profile", "email"}},
		logins: map[string]login{},
	}, nil
}

func local(host string) bool {
	ip := net.ParseIP(host)
	return host == "localhost" || ip != nil && ip.IsLoopback()
}

// Start begins a sign-in. It returns its secret name (state) and the address to
// open. If silent, the platform never shows a page: it confirms a person who is
// already signed in there, or sends back the error "login_required".
func (c *Client) Start(silent bool) (state, address string, err error) {
	oauth, _, err := c.connect()
	if err != nil {
		return "", "", err
	}
	l := login{nonce: oauth2.GenerateVerifier(), verifier: oauth2.GenerateVerifier(), expires: time.Now().Add(patience)}
	state = oauth2.GenerateVerifier() // 32 random bytes

	c.mu.Lock()
	defer c.mu.Unlock()
	for s, old := range c.logins {
		if time.Now().After(old.expires) {
			delete(c.logins, s)
		}
	}
	if len(c.logins) >= maxLogins {
		return "", "", errors.New("too many sign-ins in progress")
	}
	c.logins[state] = l
	options := []oauth2.AuthCodeOption{oidc.Nonce(l.nonce), oauth2.S256ChallengeOption(l.verifier)}
	if silent {
		options = append(options, oauth2.SetAuthURLParam("prompt", "none"))
	}
	return state, oauth.AuthCodeURL(state, options...), nil
}

// Finish exchanges the code that the platform gave to the browser, and returns
// the person. Each sign-in works once.
func (c *Client) Finish(ctx context.Context, state, code string) (Person, error) {
	c.mu.Lock()
	l, ok := c.logins[state]
	delete(c.logins, state)
	c.mu.Unlock()
	if !ok || time.Now().After(l.expires) {
		return Person{}, ErrExpired
	}
	oauth, server, err := c.connect()
	if err != nil {
		return Person{}, err
	}
	ctx = oidc.ClientContext(ctx, c.http)
	tokens, err := oauth.Exchange(ctx, code, oauth2.VerifierOption(l.verifier))
	if err != nil {
		return Person{}, err
	}

	// The ID token proves that this answer is for our site and for this sign-in.
	raw, _ := tokens.Extra("id_token").(string)
	id, err := server.VerifierContext(ctx, &oidc.Config{ClientID: oauth.ClientID}).Verify(ctx, raw)
	if err != nil {
		return Person{}, fmt.Errorf("ID token: %w", err)
	}
	if id.Nonce != l.nonce {
		return Person{}, errors.New("ID token: made for another sign-in")
	}
	// The access token holds the person and their roles, as the platform documents it.
	access, err := server.VerifierContext(ctx, &oidc.Config{ClientID: audience}).Verify(ctx, tokens.AccessToken)
	if err != nil {
		return Person{}, fmt.Errorf("access token: %w", err)
	}
	var claims struct {
		Type  string   `json:"typ"`
		Email string   `json:"email"`
		Roles []string `json:"roles"`
	}
	if err := access.Claims(&claims); err != nil {
		return Person{}, fmt.Errorf("access token: %w", err)
	}
	if claims.Type != "Bearer" || claims.Email == "" {
		return Person{}, errors.New("access token: no address, or another type of token")
	}
	p := Person{Email: claims.Email}
	for _, name := range claims.Roles {
		if role, ok := roles[name]; ok {
			p.Roles = append(p.Roles, role)
		}
	}
	return p, nil
}

// connect reads the addresses of the platform's sign-in server, once.
func (c *Client) connect() (oauth2.Config, *oidc.Provider, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.server == nil {
		server, err := oidc.NewProvider(oidc.ClientContext(context.Background(), c.http), c.issuer)
		if err != nil {
			return oauth2.Config{}, nil, err // tried again at the next sign-in
		}
		c.server, c.oauth.Endpoint = server, server.Endpoint()
		c.oauth.Endpoint.AuthStyle = oauth2.AuthStyleInParams // a public client: a name, no secret
	}
	return c.oauth, c.server, nil
}
