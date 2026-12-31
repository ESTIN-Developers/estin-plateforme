// Package api exposes the PFE business rules over HTTP with Gin.
//
// Each handler reads the request, calls one pfe.Service method with the
// signed-in user, and writes the result as JSON. Business errors become
// {"error": CODE, "message": ..., "details": {...}} with the matching status.
package api

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"

	"gis-estin/pfe/google"
	"gis-estin/pfe/pfe"
	"gis-estin/pfe/platform"
)

// Config is what main chooses at start-up.
type Config struct {
	StaticDir    string     // built front end (frontend/dist), served for every path that is not /api
	DemoAccounts bool       // fictional people can be opened from their address, without a password
	DemoPeople   []pfe.User // real people who agreed to have a demo button too

	// "Sign in with Google" is on when GoogleClientID is set.
	GoogleClientID string
	Google         interface { // *google.Verifier, or a fake in the tests
		Email(ctx context.Context, credential string) (string, error)
	}

	// The sign-in of the ESTIN platform is on when Platform is set.
	Platform interface { // *platform.Client, or a fake in the tests
		Start(silent bool) (state, address string, err error)
		Finish(ctx context.Context, state, code string) (platform.Person, error)
	}
}

// API holds the service and the open sessions.
type API struct {
	svc      *pfe.Service
	cfg      Config
	mu       sync.Mutex
	sessions map[string]string // token -> user id
	choices  map[string]choice // people that the platform confirmed, who still choose their role
}

type choice struct {
	accounts []pfe.User
	expires  time.Time
}

// New builds the Gin router.
func New(svc *pfe.Service, cfg Config) *gin.Engine {
	a := &API{svc: svc, cfg: cfg, sessions: map[string]string{}, choices: map[string]choice{}}
	r := gin.New()
	r.Use(gin.Recovery())

	r.GET("/health", func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"status": "ok"}) })

	g := r.Group("/api")
	g.GET("/auth/options", func(c *gin.Context) {
		// This answer is public: names and roles only, no address.
		people := []gin.H{}
		for i, p := range cfg.DemoPeople {
			if cfg.DemoAccounts {
				people = append(people, gin.H{"number": i + 1, "name": p.Name, "role": p.Role})
			}
		}
		c.JSON(http.StatusOK, gin.H{"demoAccounts": cfg.DemoAccounts, "demoPeople": people, "googleClientId": cfg.GoogleClientID, "platform": cfg.Platform != nil})
	})
	g.POST("/auth/sign-in", a.signIn)
	g.POST("/auth/google", a.signInGoogle)
	g.POST("/auth/platform/start", a.startPlatform)
	g.POST("/auth/platform", a.signInPlatform)

	auth := g.Group("", a.requireUser)
	auth.GET("/me", func(c *gin.Context) { c.JSON(http.StatusOK, user(c)) })
	auth.POST("/auth/sign-out", a.signOut)

	// Teacher: subjects (US-03, 04, 05, 07) and applications (US-12, 13, 14).
	auth.GET("/teacher/subjects", func(c *gin.Context) { reply(c, http.StatusOK)(svc.TeacherSubjects(user(c))) })
	auth.POST("/teacher/subjects", func(c *gin.Context) {
		var in pfe.SubjectInput
		if bind(c, &in) {
			reply(c, http.StatusCreated)(svc.CreateSubject(user(c), in))
		}
	})
	auth.GET("/teacher/subjects/:id", withID(func(c *gin.Context, id int) { reply(c, http.StatusOK)(svc.TeacherSubject(user(c), id)) }))
	auth.PUT("/teacher/subjects/:id", withID(func(c *gin.Context, id int) {
		var in pfe.SubjectInput
		if bind(c, &in) {
			reply(c, http.StatusOK)(svc.UpdateSubject(user(c), id, in))
		}
	}))
	auth.DELETE("/teacher/subjects/:id", withID(func(c *gin.Context, id int) {
		if err := svc.DeleteSubject(user(c), id); err != nil {
			fail(c, err)
			return
		}
		c.Status(http.StatusNoContent)
	}))
	auth.POST("/teacher/subjects/:id/submit", withID(func(c *gin.Context, id int) { reply(c, http.StatusOK)(svc.SubmitSubject(user(c), id)) }))
	auth.GET("/teacher/subjects/:id/applications", withID(func(c *gin.Context, id int) {
		sb, apps, err := svc.SubjectApplications(user(c), id, pfe.ApplicationStatus(c.Query("status")))
		if err != nil {
			fail(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"subject": sb, "applications": apps})
	}))
	auth.POST("/teacher/applications/:id/decision", withID(func(c *gin.Context, id int) {
		var in struct {
			Accept bool `json:"accept"`
		}
		if bind(c, &in) {
			reply(c, http.StatusOK)(svc.DecideApplication(user(c), id, in.Accept))
		}
	}))
	auth.POST("/teacher/applications/:id/assign", withID(func(c *gin.Context, id int) { reply(c, http.StatusCreated)(svc.Assign(user(c), id)) }))

	// PFE office: decide on subjects (US-06) and history (BR18).
	auth.GET("/admin/subjects/review", func(c *gin.Context) {
		reply(c, http.StatusOK)(svc.SubjectsToReview(user(c), pfe.ReviewFilter{TeacherID: c.Query("teacher"), Domain: c.Query("domain")}))
	})
	auth.POST("/admin/subjects/:id/open", withID(func(c *gin.Context, id int) { reply(c, http.StatusOK)(svc.ReviewSubject(user(c), id)) }))
	auth.POST("/admin/subjects/:id/decision", withID(func(c *gin.Context, id int) {
		var in struct {
			Decision pfe.Decision `json:"decision"`
			Reason   string       `json:"reason"`
		}
		if bind(c, &in) {
			reply(c, http.StatusOK)(svc.DecideSubject(user(c), id, in.Decision, in.Reason))
		}
	}))
	auth.GET("/admin/history", func(c *gin.Context) { reply(c, http.StatusOK)(svc.History(user(c))) })

	// PFE office: overview (US-16, 17) and assignment report (US-18).
	auth.GET("/admin/overview", func(c *gin.Context) { reply(c, http.StatusOK)(svc.Overview(user(c), c.Query("q"))) })
	auth.GET("/admin/report", func(c *gin.Context) { reply(c, http.StatusOK)(svc.Report(user(c), reportFilter(c))) })
	auth.GET("/admin/report.xlsx", reportExcel(svc))

	// Catalog (US-08) and applications (US-10, 11), my PFE (US-15).
	auth.GET("/catalog", func(c *gin.Context) {
		reply(c, http.StatusOK)(svc.Catalog(user(c), pfe.CatalogFilter{Query: c.Query("q"), Domain: c.Query("domain")}))
	})
	auth.GET("/catalog/:id", withID(func(c *gin.Context, id int) { reply(c, http.StatusOK)(svc.CatalogSubject(user(c), id)) }))
	auth.POST("/catalog/:id/apply", withID(func(c *gin.Context, id int) {
		var in struct {
			Motivation string `json:"motivation"`
		}
		if bind(c, &in) {
			reply(c, http.StatusCreated)(svc.Apply(user(c), id, in.Motivation))
		}
	}))
	auth.GET("/student/applications", func(c *gin.Context) { reply(c, http.StatusOK)(svc.MyApplications(user(c))) })
	auth.POST("/student/applications/:id/withdraw", withID(func(c *gin.Context, id int) { reply(c, http.StatusOK)(svc.Withdraw(user(c), id)) }))
	auth.GET("/student/pfe", func(c *gin.Context) { reply(c, http.StatusOK)(svc.AssignmentOf(user(c), "")) })

	fileRoutes(auth, svc)

	r.NoRoute(notFound(cfg.StaticDir))
	return r
}

// ---------- sessions (stand-in for A1's sign-in) ----------

// signIn opens a demo account: a fictional person by address, or one of
// Config.DemoPeople by number.
func (a *API) signIn(c *gin.Context) {
	var in struct {
		Email  string `json:"email"`
		Number int    `json:"number"`
	}
	if !bind(c, &in) {
		return
	}
	if !a.cfg.DemoAccounts {
		refuse(c, "Demo accounts are closed. Sign in with Google")
		return
	}
	if n := in.Number; n > 0 && n <= len(a.cfg.DemoPeople) {
		a.open(c)(a.svc.SignInVerified(a.cfg.DemoPeople[n-1].Email, a.cfg.DemoPeople[n-1].Role)) // chosen in the settings file
		return
	}
	a.open(c)(a.svc.SignIn(in.Email))
}

// signInGoogle opens the account of the person behind a Google ID token. If they
// have several roles, it first answers with the list, and the browser sends the
// token again with the chosen role.
func (a *API) signInGoogle(c *gin.Context) {
	var in struct {
		Credential string   `json:"credential"`
		Role       pfe.Role `json:"role"`
	}
	if !bind(c, &in) {
		return
	}
	if a.cfg.GoogleClientID == "" {
		refuse(c, "Sign in with Google is not set up on this server")
		return
	}
	email, err := a.cfg.Google.Email(c.Request.Context(), in.Credential)
	if errors.Is(err, google.ErrNotSchoolAccount) {
		refuse(c, "Choose your school account (@"+google.Domain+")")
		return
	}
	if err != nil {
		log.Print("google sign-in: ", err)
		refuse(c, "Google could not confirm this account. Try again")
		return
	}
	if mine := a.svc.Accounts(email); in.Role == "" && len(mine) > 1 {
		roles := []pfe.Role{}
		for _, u := range mine {
			roles = append(roles, u.Role)
		}
		c.JSON(http.StatusOK, gin.H{"name": mine[0].Name, "roles": roles})
		return
	}
	a.open(c)(a.svc.SignInVerified(email, in.Role))
}

// startPlatform gives the address where the platform confirms the person. The
// browser keeps the state, and compares it when the person comes back.
func (a *API) startPlatform(c *gin.Context) {
	var in struct {
		Silent bool `json:"silent"`
	}
	if !bind(c, &in) {
		return
	}
	if a.cfg.Platform == nil {
		refuse(c, "Sign in with the ESTIN platform is not set up on this server")
		return
	}
	state, address, err := a.cfg.Platform.Start(in.Silent)
	if err != nil {
		log.Print("platform sign-in: ", err)
		refuse(c, "The ESTIN platform cannot be reached. Try again later")
		return
	}
	c.JSON(http.StatusOK, gin.H{"state": state, "url": address})
}

// signInPlatform opens the account of the person that the platform confirmed.
// The role must be in our list and on the platform. If several remain, it first
// answers with the list, and the browser sends the new state with the chosen role.
func (a *API) signInPlatform(c *gin.Context) {
	var in struct {
		State string   `json:"state"`
		Code  string   `json:"code"`
		Role  pfe.Role `json:"role"`
	}
	if !bind(c, &in) {
		return
	}
	if a.cfg.Platform == nil {
		refuse(c, "Sign in with the ESTIN platform is not set up on this server")
		return
	}
	if in.Role != "" {
		a.chooseRole(c, in.State, in.Role)
		return
	}
	person, err := a.cfg.Platform.Finish(c.Request.Context(), in.State, in.Code)
	if errors.Is(err, platform.ErrExpired) {
		refuse(c, "This sign-in took too long. Start again")
		return
	}
	if err != nil {
		log.Print("platform sign-in: ", err)
		refuse(c, "The ESTIN platform could not confirm this account. Try again")
		return
	}
	listed := a.svc.Accounts(person.Email)
	mine := slices.DeleteFunc(slices.Clone(listed), func(u pfe.User) bool { return !slices.Contains(person.Roles, u.Role) })
	switch {
	case len(listed) == 0:
		refuse(c, "Your account is not in the list of the PFE platform. Ask the PFE office to add you")
	case len(mine) == 0:
		refuse(c, "Your role on the ESTIN platform does not open the PFE platform")
	case len(mine) == 1:
		a.open(c)(a.svc.SignInVerified(person.Email, mine[0].Role))
	default:
		a.askRole(c, mine)
	}
}

// askRole keeps the accounts of a confirmed person for five minutes.
func (a *API) askRole(c *gin.Context, accounts []pfe.User) {
	state, err := newToken()
	if err != nil {
		fail(c, err)
		return
	}
	a.mu.Lock()
	for s, old := range a.choices {
		if time.Now().After(old.expires) {
			delete(a.choices, s)
		}
	}
	a.choices[state] = choice{accounts, time.Now().Add(5 * time.Minute)}
	a.mu.Unlock()
	roles := []pfe.Role{}
	for _, u := range accounts {
		roles = append(roles, u.Role)
	}
	c.JSON(http.StatusOK, gin.H{"state": state, "name": accounts[0].Name, "roles": roles})
}

func (a *API) chooseRole(c *gin.Context, state string, role pfe.Role) {
	a.mu.Lock()
	asked, ok := a.choices[state]
	delete(a.choices, state)
	a.mu.Unlock()
	if !ok || time.Now().After(asked.expires) {
		refuse(c, "This sign-in took too long. Start again")
		return
	}
	for _, u := range asked.accounts {
		if u.Role == role {
			a.open(c)(a.svc.SignInVerified(u.Email, role))
			return
		}
	}
	refuse(c, "You do not have this role")
}

func refuse(c *gin.Context, message string) {
	fail(c, &pfe.Error{Kind: pfe.KindUnauthorized, Code: "UNAUTHORIZED", Message: message})
}

// open answers with a new session for the user, or with the error.
func (a *API) open(c *gin.Context) func(pfe.User, string, error) {
	return func(u pfe.User, landing string, err error) {
		if err != nil {
			fail(c, err)
			return
		}
		a.newSession(c, u, landing)
	}
}

func (a *API) newSession(c *gin.Context, u pfe.User, landing string) {
	token, err := newToken()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "INTERNAL", "message": "Could not open a session"})
		return
	}
	a.mu.Lock()
	a.sessions[token] = u.ID
	a.mu.Unlock()
	c.JSON(http.StatusOK, gin.H{"token": token, "user": u, "landing": landing})
}

func newToken() (string, error) {
	b := make([]byte, 24)
	_, err := rand.Read(b)
	return hex.EncodeToString(b), err
}

func (a *API) signOut(c *gin.Context) {
	a.mu.Lock()
	delete(a.sessions, c.GetString("token"))
	a.mu.Unlock()
	c.Status(http.StatusNoContent)
}

// requireUser finds the user of the Bearer token, or answers 401.
func (a *API) requireUser(c *gin.Context) {
	token := strings.TrimPrefix(c.GetHeader("Authorization"), "Bearer ")
	a.mu.Lock()
	id, ok := a.sessions[token]
	a.mu.Unlock()
	u, found := a.svc.User(id)
	if !ok || !found {
		c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "UNAUTHORIZED", "message": "Sign-in required"})
		return
	}
	c.Set("token", token)
	c.Set("user", u)
	c.Next()
}

// ---------- helpers ----------

func user(c *gin.Context) pfe.User { u, _ := c.Get("user"); return u.(pfe.User) }

// reply writes v with status, or the error.
func reply(c *gin.Context, status int) func(any, error) {
	return func(v any, err error) {
		if err != nil {
			fail(c, err)
			return
		}
		c.JSON(status, v)
	}
}

func bind(c *gin.Context, v any) bool {
	if err := c.ShouldBindJSON(v); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "BAD_REQUEST", "message": "The request body is not valid JSON"})
		return false
	}
	return true
}

func withID(h func(*gin.Context, int)) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.Atoi(c.Param("id"))
		if err != nil || id <= 0 {
			c.JSON(http.StatusNotFound, gin.H{"error": "NOT_FOUND", "message": "Not found"})
			return
		}
		h(c, id)
	}
}

var statusOf = map[pfe.Kind]int{
	pfe.KindInvalid: http.StatusBadRequest, pfe.KindUnauthorized: http.StatusUnauthorized,
	pfe.KindForbidden: http.StatusForbidden, pfe.KindNotFound: http.StatusNotFound, pfe.KindConflict: http.StatusConflict,
}

func fail(c *gin.Context, err error) {
	var e *pfe.Error
	if !errors.As(err, &e) {
		log.Print(err) // for example, the database file cannot be written
		c.JSON(http.StatusInternalServerError, gin.H{"error": "INTERNAL", "message": "Unexpected error"})
		return
	}
	body := gin.H{"error": e.Code, "message": e.Message}
	if len(e.Details) > 0 {
		body["details"] = e.Details
	}
	c.JSON(statusOf[e.Kind], body)
}

// notFound answers unknown API routes with a JSON 404 and serves the built
// React app (frontend/dist) for every other path, so React Router handles it.
func notFound(dir string) gin.HandlerFunc {
	index := filepath.Join(dir, "index.html")
	return func(c *gin.Context) {
		path := c.Request.URL.Path
		if _, err := os.Stat(index); err != nil || strings.HasPrefix(path, "/api/") {
			c.JSON(http.StatusNotFound, gin.H{"error": "NOT_FOUND", "message": "Not found"})
			return
		}
		p := filepath.Join(dir, filepath.Clean("/"+path))
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			c.File(p)
			return
		}
		c.Header("Cache-Control", "no-cache") // so a new build is picked up at once
		c.File(index)
	}
}
