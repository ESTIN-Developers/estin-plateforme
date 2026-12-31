package api_test

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"gis-estin/pfe/api"
	"gis-estin/pfe/demo"
	"gis-estin/pfe/google"
	"gis-estin/pfe/pfe"
)

// fakeGoogle reads the credential as the address itself.
type fakeGoogle struct{}

func (fakeGoogle) Email(_ context.Context, credential string) (string, error) {
	switch {
	case credential == "broken":
		return "", errors.New("bad signature")
	case !strings.HasSuffix(credential, "@estin.dz"):
		return "", google.ErrNotSchoolAccount
	}
	return credential, nil
}

func TestGoogleSignIn(t *testing.T) {
	gin.SetMode(gin.TestMode)
	real := pfe.User{ID: "real@estin.dz", Email: "real@estin.dz", Name: "Real Person", Role: pfe.RoleAdmin}
	svc, err := demo.New([]pfe.User{real})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Close()

	for _, c := range []struct {
		name, path, field, value string
		cfg                      api.Config
		status                   int
		says                     string
	}{
		{"a listed person gets their role", "google", "credential", "real@estin.dz", api.Config{GoogleClientID: "id"}, 200, ""},
		{"a school account that is not listed", "google", "credential", "ghost@estin.dz", api.Config{GoogleClientID: "id"}, 401, "reference data"},
		{"another Google account", "google", "credential", "x@gmail.com", api.Config{GoogleClientID: "id"}, 401, "school account"},
		{"a false token", "google", "credential", "broken", api.Config{GoogleClientID: "id"}, 401, "could not confirm"},
		{"Google is off", "google", "credential", "real@estin.dz", api.Config{}, 401, "not set up"},
		{"typing a real person's address", "sign-in", "email", "real@estin.dz", api.Config{DemoAccounts: true, GoogleClientID: "id"}, 401, "Google"},
		{"a demo account", "sign-in", "email", "k.benali@estin.dz", api.Config{DemoAccounts: true, GoogleClientID: "id"}, 200, ""},
		{"demo accounts closed", "sign-in", "email", "k.benali@estin.dz", api.Config{GoogleClientID: "id"}, 401, "closed"},
	} {
		t.Run(c.name, func(t *testing.T) {
			c.cfg.Google = fakeGoogle{}
			cl := &client{t: t, h: api.New(svc, c.cfg)}
			var res struct{ Token, Landing, Message string }
			if code := cl.do("POST", "/api/auth/"+c.path, map[string]string{c.field: c.value}, &res); code != c.status || !strings.Contains(res.Message, c.says) {
				t.Fatalf("got %d %q", code, res.Message)
			}
			if (res.Token != "") != (c.status == 200) {
				t.Errorf("token %q with status %d", res.Token, c.status)
			}
			if c.value == "real@estin.dz" && c.status == 200 {
				cl.token = res.Token
				if code := cl.do("GET", "/api/admin/overview", nil, nil); code != 200 || res.Landing != "review" {
					t.Errorf("administrator page: %d, landing %q", code, res.Landing)
				}
			}
		})
	}
}

// A person of the list can have a demo button. The public page shows no address.
func TestDemoPeople(t *testing.T) {
	gin.SetMode(gin.TestMode)
	mate := pfe.User{ID: "mate@estin.dz", Email: "mate@estin.dz", Name: "Team Mate", Role: pfe.RoleTeacher}
	svc, err := demo.New([]pfe.User{mate})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Close()
	try := func(open bool, body map[string]any) (int, string) {
		c := &client{t: t, h: api.New(svc, api.Config{DemoAccounts: open, DemoPeople: []pfe.User{mate}})}
		var res struct{ User pfe.User }
		return c.do("POST", "/api/auth/sign-in", body, &res), res.User.Name
	}
	if code, name := try(true, map[string]any{"number": 1}); code != 200 || name != "Team Mate" {
		t.Errorf("the button: %d %q", code, name)
	}
	for name, body := range map[string]map[string]any{"typed address": {"email": "mate@estin.dz"}, "unknown number": {"number": 2}, "negative": {"number": -1}} {
		if code, _ := try(true, body); code != 401 {
			t.Errorf("%s: %d", name, code)
		}
	}
	if code, _ := try(false, map[string]any{"number": 1}); code != 401 {
		t.Errorf("demo accounts closed: %d", code)
	}
	for _, open := range []bool{true, false} {
		c := &client{t: t, h: api.New(svc, api.Config{DemoAccounts: open, DemoPeople: []pfe.User{mate}})}
		var res map[string]any
		c.do("GET", "/api/auth/options", nil, &res)
		if text := fmt.Sprint(res); strings.Contains(text, "mate@") || strings.Contains(text, "Team Mate") != open {
			t.Errorf("open %v: %s", open, text)
		}
	}
}

// A person with several roles is asked which one to open. Only the roles written
// in the list are accepted.
func TestGoogleAsksForTheRole(t *testing.T) {
	gin.SetMode(gin.TestMode)
	account := func(name string, role pfe.Role) pfe.User {
		return pfe.User{ID: "two@estin.dz:" + name, Email: "two@estin.dz", Name: "Two Roles", Role: role}
	}
	svc, err := demo.New([]pfe.User{account("student", pfe.RoleStudent), account("teacher", pfe.RoleTeacher)})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Close()
	type answer struct {
		Token, Landing, Message, Name string
		Roles                         []pfe.Role
		User                          pfe.User
	}
	try := func(role string) (int, answer, *client) {
		c := &client{t: t, h: api.New(svc, api.Config{GoogleClientID: "id", Google: fakeGoogle{}})}
		var res answer
		code := c.do("POST", "/api/auth/google", map[string]string{"credential": "two@estin.dz", "role": role}, &res)
		c.token = res.Token
		return code, res, c
	}
	if code, res, _ := try(""); code != 200 || res.Token != "" || res.Name != "Two Roles" || len(res.Roles) != 2 {
		t.Errorf("the question: %d %+v", code, res)
	}
	if code, res, c := try("ETUDIANT"); code != 200 || res.Landing != "catalog" || c.do("GET", "/api/student/applications", nil, nil) != 200 || c.do("GET", "/api/admin/overview", nil, nil) != 403 {
		t.Errorf("as a student: %d %+v", code, res)
	}
	if code, res, _ := try("ENSEIGNANT"); code != 200 || res.Landing != "my-subjects" || res.User.ID != "two@estin.dz:teacher" {
		t.Errorf("as a teacher: %d %+v", code, res)
	}
	for _, role := range []string{"ADMIN_PFE", "boss"} {
		if code, res, _ := try(role); code != 401 || res.Token != "" || !strings.Contains(res.Message, "do not have this role") {
			t.Errorf("%s: %d %+v", role, code, res)
		}
	}
}
