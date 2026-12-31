package pfe_test

import (
	"path/filepath"
	"reflect"
	"sync"
	"testing"

	"gis-estin/pfe/demo"
	"gis-estin/pfe/pfe"
)

// Everything a user did is still there after the server restarts.
func TestDataSurvivesARestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "pfe.db")
	open := func() *pfe.Service { return must(demo.New(nil, pfe.WithDatabase(path))) }
	screens := func(s *pfe.Service) []any {
		admin, _ := s.User("adm-1")
		student, _ := s.User("etu-7")
		return []any{must(s.Overview(admin, "")), must(s.Report(admin, pfe.ReportFilter{})), must(s.History(admin)),
			must(s.Events(admin)), must(s.SubjectsToReview(admin, pfe.ReviewFilter{})), must(s.MyApplications(student))}
	}

	s := open()
	student, _ := s.User("etu-7")
	free := must(s.Catalog(student, pfe.CatalogFilter{OpenOnly: true}))
	must(s.Apply(student, free[0].ID, "Accents are kept: é è ç, and 'quotes' too"))
	before := screens(s)
	s.Close()

	s = open()
	defer s.Close()
	if after := screens(s); !reflect.DeepEqual(before, after) {
		t.Errorf("the data changed after a restart\nbefore %+v\nafter  %+v", before, after)
	}
}

// Two clicks at the same moment cannot take the last place (BR8), even from
// two servers that share the database file.
func TestLastPlaceIsGivenOnce(t *testing.T) {
	path := filepath.Join(t.TempDir(), "pfe.db")
	f := setup(t, pfe.WithDatabase(path))
	second := must(pfe.New(demo.Users(), pfe.WithDatabase(path)))
	defer second.Close()

	sb := f.validated(f.t1)
	a := must(f.s.Apply(f.st1, sb.ID, "x"))
	b := must(f.s.Apply(f.st2, sb.ID, "x"))
	must(f.s.DecideApplication(f.t1, a.ID, true))
	must(f.s.DecideApplication(f.t1, b.ID, true))

	errs := make([]error, 2)
	var wg sync.WaitGroup
	for i, try := range []struct {
		s  *pfe.Service
		id int
	}{{f.s, a.ID}, {second, b.ID}} {
		wg.Go(func() { _, errs[i] = try.s.Assign(f.t1, try.id) })
	}
	wg.Wait()
	if (errs[0] == nil) == (errs[1] == nil) {
		t.Fatalf("exactly one assignment must succeed, got %v and %v", errs[0], errs[1])
	}
	for _, err := range errs {
		if err != nil {
			refused(t, err, pfe.KindConflict, "SUBJECT_FULL")
		}
	}
}

// A person removed from the list keeps their name in past data, but cannot
// sign in any more.
func TestFormerUserKeepsTheirName(t *testing.T) {
	path := filepath.Join(t.TempDir(), "pfe.db")
	teacher := pfe.User{ID: "left@estin.dz", Email: "left@estin.dz", Name: "Left Teacher", Role: pfe.RoleTeacher}
	s := must(demo.New([]pfe.User{teacher}, pfe.WithDatabase(path)))
	must(s.CreateSubject(teacher, input(title("Old subject"))))
	s.Close()

	s = must(demo.New(nil, pfe.WithDatabase(path)))
	defer s.Close()
	admin, _ := s.User("adm-1")
	if p := must(s.Overview(admin, "old subject")).Projects; len(p) != 1 || p[0].Supervisor.Name != "Left Teacher" {
		t.Errorf("got %+v", p)
	}
	_, _, err := s.SignInVerified(teacher.Email, "")
	refused(t, err, pfe.KindUnauthorized, "")
}
