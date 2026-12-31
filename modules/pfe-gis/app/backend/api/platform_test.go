package api_test

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"gis-estin/pfe/api"
	"gis-estin/pfe/demo"
	"gis-estin/pfe/pfe"
	"gis-estin/pfe/platform"
)

// fakePlatform reads the code as "address role role".
type fakePlatform struct{}

func (fakePlatform) Start(silent bool) (string, string, error) {
	if silent {
		return "s", "https://platform.example/auth?prompt=none", nil
	}
	return "s", "https://platform.example/auth", nil
}

func (fakePlatform) Finish(_ context.Context, state, code string) (platform.Person, error) {
	if state != "s" {
		return platform.Person{}, platform.ErrExpired
	}
	if code == "broken" {
		return platform.Person{}, errors.New("bad signature")
	}
	p := platform.Person{}
	for i, word := range strings.Fields(code) {
		if i == 0 {
			p.Email = word
		} else {
			p.Roles = append(p.Roles, pfe.Role(word))
		}
	}
	return p, nil
}

func TestPlatformSignIn(t *testing.T) {
	gin.SetMode(gin.TestMode)
	account := func(id, email string, role pfe.Role) pfe.User {
		return pfe.User{ID: id, Email: email, Name: "Name of " + email, Role: role}
	}
	svc, err := demo.New([]pfe.User{
		account("one", "one@estin.dz", pfe.RoleTeacher),
		account("two-s", "two@estin.dz", pfe.RoleStudent), account("two-t", "two@estin.dz", pfe.RoleTeacher),
	})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Close()
	type answer struct {
		Token, Landing, Message, Name, State, URL string
		Roles                                     []pfe.Role
		User                                      pfe.User
	}
	c := &client{t: t, h: api.New(svc, api.Config{Platform: fakePlatform{}})}
	post := func(path string, body map[string]any) (int, answer) {
		var res answer
		code := c.do("POST", "/api/auth/platform"+path, body, &res)
		return code, res
	}

	if code, res := post("/start", map[string]any{"silent": true}); code != 200 || res.State != "s" || !strings.Contains(res.URL, "prompt=none") {
		t.Errorf("start: %d %+v", code, res)
	}
	for _, try := range []struct{ name, state, code, user, message string }{
		{"a listed teacher", "s", "one@estin.dz ENSEIGNANT", "one", ""},
		{"an address in capitals", "s", "One@estin.dz ENSEIGNANT", "one", ""},
		{"two accounts, one role on the platform", "s", "two@estin.dz ENSEIGNANT", "two-t", ""},
		{"not in our list", "s", "ghost@estin.dz ETUDIANT", "", "not in the list"},
		{"a role that our list does not give", "s", "one@estin.dz ADMIN_PFE", "", "Your role"},
		{"no role on the platform", "s", "one@estin.dz", "", "Your role"},
		{"an unknown sign-in", "other", "one@estin.dz ENSEIGNANT", "", "took too long"},
		{"a false answer", "s", "broken", "", "could not confirm"},
	} {
		t.Run(try.name, func(t *testing.T) {
			code, res := post("", map[string]any{"state": try.state, "code": try.code})
			if want := map[bool]int{true: 200, false: 401}[try.user != ""]; code != want || res.User.ID != try.user || (res.Token != "") != (try.user != "") || !strings.Contains(res.Message, try.message) {
				t.Errorf("got %d %+v", code, res)
			}
		})
	}

	t.Run("two roles: the person chooses, once", func(t *testing.T) {
		ask := func() string {
			code, res := post("", map[string]any{"state": "s", "code": "two@estin.dz ETUDIANT ENSEIGNANT"})
			if code != 200 || res.Token != "" || len(res.Roles) != 2 || res.State == "" {
				t.Fatalf("the question: %d %+v", code, res)
			}
			return res.State
		}
		state := ask()
		if code, res := post("", map[string]any{"state": state, "role": "ETUDIANT"}); code != 200 || res.User.ID != "two-s" || res.Landing != "catalog" {
			t.Errorf("as a student: %d %+v", code, res)
		}
		if code, _ := post("", map[string]any{"state": state, "role": "ENSEIGNANT"}); code != 401 {
			t.Errorf("used twice: %d", code)
		}
		if code, _ := post("", map[string]any{"state": ask(), "role": "ADMIN_PFE"}); code != 401 {
			t.Errorf("a role that was not offered: %d", code)
		}
		if code, _ := post("", map[string]any{"state": "s", "role": "ADMIN_PFE"}); code != 401 {
			t.Errorf("a role without any proof: %d", code)
		}
	})

	t.Run("switched off", func(t *testing.T) {
		c.h = api.New(svc, api.Config{})
		var options struct{ Platform bool }
		c.do("GET", "/api/auth/options", nil, &options)
		start, _ := post("/start", map[string]any{})
		finish, _ := post("", map[string]any{"state": "s", "code": "one@estin.dz ENSEIGNANT"})
		if options.Platform || start != 401 || finish != 401 {
			t.Errorf("got %v %d %d", options.Platform, start, finish)
		}
	})
}
