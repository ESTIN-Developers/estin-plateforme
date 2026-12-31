package api_test

import (
	"fmt"
	"net/http"
	"testing"

	"gis-estin/pfe/pfe"
)

func TestHealth(t *testing.T) {
	c := &client{t: t, h: newServer(t, false)}
	var res map[string]string
	if code := c.do("GET", "/health", nil, &res); code != http.StatusOK || res["status"] != "ok" {
		t.Fatalf("health: %d %v", code, res)
	}
}

func TestSessionEndsWithSignOut(t *testing.T) {
	c := signIn(t, newServer(t, false), "k.benali@estin.dz")
	var me pfe.User
	if code := c.do("GET", "/api/me", nil, &me); code != http.StatusOK || me.Role != pfe.RoleTeacher {
		t.Fatalf("me: %d %+v", code, me)
	}
	if code := c.do("POST", "/api/auth/sign-out", nil, nil); code != http.StatusNoContent {
		t.Fatalf("sign-out: %d", code)
	}
	if code := c.do("GET", "/api/me", nil, nil); code != http.StatusUnauthorized {
		t.Fatalf("me after sign-out: %d, want 401", code)
	}
}

func TestEditAndDeleteDraft(t *testing.T) {
	h := newServer(t, false)
	owner, other := signIn(t, h, "k.benali@estin.dz"), signIn(t, h, "s.haddad@estin.dz")
	in := pfe.SubjectInput{Title: "First title", Description: "Text", ProblemStatement: "Text", Objectives: "Text",
		Technologies: "Go", Skills: "Text", Domain: "Security", Capacity: 1}
	var sb pfe.Subject
	if code := owner.do("POST", "/api/teacher/subjects", in, &sb); code != http.StatusCreated {
		t.Fatalf("create: %d", code)
	}
	path := fmt.Sprintf("/api/teacher/subjects/%d", sb.ID)

	in.Title = "Second title"
	if code := other.do("PUT", path, in, nil); code != http.StatusForbidden {
		t.Errorf("edit by another teacher: %d, want 403", code)
	}
	if code := owner.do("PUT", path, in, &sb); code != http.StatusOK || sb.Title != "Second title" {
		t.Errorf("edit: %d %q", code, sb.Title)
	}
	if code := other.do("DELETE", path, nil, nil); code != http.StatusForbidden {
		t.Errorf("delete by another teacher: %d, want 403", code)
	}
	if code := owner.do("DELETE", path, nil, nil); code != http.StatusNoContent {
		t.Errorf("delete: %d", code)
	}
	if code := owner.do("GET", path, nil, nil); code != http.StatusNotFound {
		t.Errorf("deleted draft: %d, want 404", code)
	}
}

func TestOpenSubjectAndWithdraw(t *testing.T) {
	h := newServer(t, true)
	student, other := signIn(t, h, "r.ziani@estin.dz"), signIn(t, h, "a.mansouri@estin.dz")
	var apps []pfe.Application
	if code := student.do("GET", "/api/student/applications", nil, &apps); code != http.StatusOK {
		t.Fatalf("applications: %d", code)
	}
	var pending *pfe.Application
	for i := range apps {
		if apps[i].Status == pfe.ApplicationPending {
			pending = &apps[i]
		}
	}
	if pending == nil {
		t.Fatal("the demo student has no pending application")
	}

	var sb pfe.Subject
	if code := student.do("GET", fmt.Sprintf("/api/catalog/%d", pending.SubjectID), nil, &sb); code != http.StatusOK || sb.ID != pending.SubjectID {
		t.Fatalf("subject: %d %+v", code, sb)
	}
	path := fmt.Sprintf("/api/student/applications/%d/withdraw", pending.ID)
	if code := other.do("POST", path, nil, nil); code != http.StatusForbidden && code != http.StatusNotFound {
		t.Errorf("withdraw by another student: %d, want a refusal", code)
	}
	var app pfe.Application
	if code := student.do("POST", path, nil, &app); code != http.StatusOK || app.Status != pfe.ApplicationWithdrawn {
		t.Errorf("withdraw: %d %s", code, app.Status)
	}
}
