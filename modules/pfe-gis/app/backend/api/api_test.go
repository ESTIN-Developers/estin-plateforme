package api_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"gis-estin/pfe/api"
	"gis-estin/pfe/demo"
	"gis-estin/pfe/pfe"
)

type client struct {
	t     *testing.T
	h     http.Handler
	token string
}

func newServer(t *testing.T, withDemo bool) http.Handler {
	t.Helper()
	gin.SetMode(gin.TestMode)
	open := func() (*pfe.Service, error) { return pfe.New(demo.Users()) }
	if withDemo {
		open = func() (*pfe.Service, error) { return demo.New(nil) }
	}
	svc, err := open()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { svc.Close() })
	return api.New(svc, api.Config{DemoAccounts: true})
}

// do sends a JSON request and decodes the JSON answer into out (if not nil).
func (c *client) do(method, path string, body any, out any) int {
	c.t.Helper()
	var buf bytes.Buffer
	if body != nil {
		_ = json.NewEncoder(&buf).Encode(body)
	}
	req := httptest.NewRequest(method, path, &buf)
	req.Header.Set("Content-Type", "application/json")
	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}
	rec := httptest.NewRecorder()
	c.h.ServeHTTP(rec, req)
	if out != nil && rec.Body.Len() > 0 {
		if err := json.Unmarshal(rec.Body.Bytes(), out); err != nil {
			c.t.Fatalf("%s %s: bad JSON %q", method, path, rec.Body.String())
		}
	}
	return rec.Code
}

func signIn(t *testing.T, h http.Handler, email string) *client {
	t.Helper()
	c := &client{t: t, h: h}
	var res struct {
		Token string `json:"token"`
	}
	if code := c.do("POST", "/api/auth/sign-in", map[string]string{"email": email}, &res); code != http.StatusOK {
		t.Fatalf("sign-in %s: status %d", email, code)
	}
	c.token = res.Token
	return c
}

type apiError struct {
	Error   string            `json:"error"`
	Details map[string]string `json:"details"`
}

func TestSignIn(t *testing.T) {
	h := newServer(t, false)
	c := &client{t: t, h: h}
	var e apiError
	if code := c.do("POST", "/api/auth/sign-in", map[string]string{"email": "someone@gmail.com"}, &e); code != 401 || e.Error != "UNAUTHORIZED" {
		t.Fatalf("outside address: %d %s", code, e.Error)
	}
	if code := c.do("GET", "/api/me", nil, nil); code != 401 {
		t.Fatalf("no token: %d", code)
	}
	var res struct {
		Landing string   `json:"landing"`
		User    pfe.User `json:"user"`
	}
	if code := c.do("POST", "/api/auth/sign-in", map[string]string{"email": " K.Benali@estin.dz "}, &res); code != 200 || res.Landing != "my-subjects" || res.User.Role != pfe.RoleTeacher {
		t.Fatalf("teacher sign-in: %d %+v", code, res)
	}
}

func TestRolesAreChecked(t *testing.T) {
	h := newServer(t, true)
	student := signIn(t, h, "r.ziani@estin.dz")
	for _, path := range []string{"/api/teacher/subjects", "/api/admin/subjects/review", "/api/admin/history", "/api/admin/overview", "/api/admin/report"} {
		if code := student.do("GET", path, nil, nil); code != http.StatusForbidden {
			t.Errorf("student GET %s: %d, want 403", path, code)
		}
	}
	teacher := signIn(t, h, "s.haddad@estin.dz")
	if code := teacher.do("GET", "/api/teacher/subjects/1", nil, nil); code != http.StatusForbidden {
		t.Errorf("another teacher's subject: %d, want 403", code)
	}
}

func TestErrorsCarryCodeAndDetails(t *testing.T) {
	h := newServer(t, false)
	teacher := signIn(t, h, "k.benali@estin.dz")
	var e apiError
	if code := teacher.do("POST", "/api/teacher/subjects", map[string]any{"title": "Only a title"}, &e); code != 400 || e.Error != "VALIDATION" || e.Details["objectives"] == "" {
		t.Fatalf("missing fields: %d %+v", code, e)
	}
	if code := teacher.do("GET", "/api/teacher/subjects/999", nil, &e); code != 404 || e.Error != "NOT_FOUND" {
		t.Fatalf("unknown subject: %d %+v", code, e)
	}
	if code := teacher.do("GET", "/api/nothing-here", nil, &e); code != 404 {
		t.Fatalf("unknown route: %d", code)
	}
}

// TestFullFlow follows a subject from writing to assignment, over HTTP only.
func TestFullFlow(t *testing.T) {
	h := newServer(t, false)
	teacher := signIn(t, h, "k.benali@estin.dz")
	admin := signIn(t, h, "admin.pfe@estin.dz")
	student := signIn(t, h, "a.mansouri@estin.dz")

	var sb pfe.Subject
	in := map[string]any{"title": "QR attendance", "description": "d", "problemStatement": "p", "objectives": "o", "domain": "SE", "capacity": 1}
	if code := teacher.do("POST", "/api/teacher/subjects", in, &sb); code != 201 || sb.Status != pfe.SubjectDraft {
		t.Fatalf("create: %d %+v", code, sb)
	}
	id := sb.ID
	if code := teacher.do("POST", fmt.Sprintf("/api/teacher/subjects/%d/submit", id), nil, &sb); code != 200 || sb.Status != pfe.SubjectSubmitted {
		t.Fatalf("submit: %d %s", code, sb.Status)
	}
	var e apiError
	if code := admin.do("POST", fmt.Sprintf("/api/admin/subjects/%d/decision", id), map[string]string{"decision": "validate"}, &e); code != 409 {
		t.Fatalf("decide before opening: %d", code)
	}
	admin.do("POST", fmt.Sprintf("/api/admin/subjects/%d/open", id), nil, nil)
	if code := admin.do("POST", fmt.Sprintf("/api/admin/subjects/%d/decision", id), map[string]string{"decision": "reject"}, &e); code != 400 || e.Error != "REASON_REQUIRED" {
		t.Fatalf("reject without reason: %d %+v", code, e)
	}
	if code := admin.do("POST", fmt.Sprintf("/api/admin/subjects/%d/decision", id), map[string]string{"decision": "validate"}, &sb); code != 200 || sb.Status != pfe.SubjectValidated {
		t.Fatalf("validate: %d %s", code, sb.Status)
	}

	var catalog []pfe.Subject
	student.do("GET", "/api/catalog?q=qr", nil, &catalog)
	if len(catalog) != 1 {
		t.Fatalf("catalog search: %d subjects", len(catalog))
	}
	var app pfe.Application
	if code := student.do("POST", fmt.Sprintf("/api/catalog/%d/apply", id), map[string]string{"motivation": "I like it"}, &app); code != 201 {
		t.Fatalf("apply: %d", code)
	}
	if code := student.do("POST", fmt.Sprintf("/api/catalog/%d/apply", id), map[string]string{"motivation": "again"}, &e); code != 409 || e.Error != "DUPLICATE" {
		t.Fatalf("apply twice: %d %+v", code, e)
	}

	if code := teacher.do("POST", fmt.Sprintf("/api/teacher/applications/%d/decision", app.ID), map[string]bool{"accept": true}, &app); code != 200 || app.Status != pfe.ApplicationAccepted {
		t.Fatalf("accept: %d %s", code, app.Status)
	}
	if code := teacher.do("POST", fmt.Sprintf("/api/teacher/applications/%d/assign", app.ID), nil, nil); code != 201 {
		t.Fatalf("assign: %d", code)
	}
	var my pfe.MyPFE
	student.do("GET", "/api/student/pfe", nil, &my)
	if !my.Assigned || my.Subject.ID != id || my.Supervisor.Name != "Karim Benali" {
		t.Fatalf("my PFE: %+v", my)
	}
	var history []pfe.HistoryEntry
	if admin.do("GET", "/api/admin/history", nil, &history); len(history) == 0 {
		t.Fatal("history is empty")
	}
	for _, h := range history {
		if !strings.Contains(h.Label, "QR attendance") {
			t.Errorf("history entry without its subject: %+v", h)
		}
	}
}

func TestDemoCampaign(t *testing.T) {
	h := newServer(t, true)
	var dash pfe.TeacherDashboard
	signIn(t, h, "k.benali@estin.dz").do("GET", "/api/teacher/subjects", nil, &dash)
	if len(dash.Subjects) != 3 || dash.CanCreate {
		t.Fatalf("Karim's subjects: %d, canCreate %v", len(dash.Subjects), dash.CanCreate)
	}
	var review []pfe.Subject
	signIn(t, h, "admin.pfe@estin.dz").do("GET", "/api/admin/subjects/review", nil, &review)
	if len(review) != 2 {
		t.Fatalf("subjects to review: %d", len(review))
	}
	var my pfe.MyPFE
	signIn(t, h, "n.cherif@estin.dz").do("GET", "/api/student/pfe", nil, &my)
	if !my.Assigned {
		t.Fatal("Nour should be assigned in the demo")
	}
}
