package pfe_test

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"gis-estin/pfe/demo"
	"gis-estin/pfe/pfe"
)

// fixture gives each test a fresh Service with the reference users.
type fixture struct {
	t             *testing.T
	s             *pfe.Service
	admin, t1, t2 pfe.User
	st1, st2, st3 pfe.User
}

func setup(t *testing.T, opts ...pfe.Option) *fixture {
	t.Helper()
	s := must(pfe.New(demo.Users(), opts...))
	t.Cleanup(func() { s.Close() })
	u := func(id string) pfe.User { x, _ := s.User(id); return x }
	return &fixture{t: t, s: s, admin: u("adm-1"), t1: u("ens-1"), t2: u("ens-2"), st1: u("etu-1"), st2: u("etu-2"), st3: u("etu-3")}
}

func input(mod ...func(*pfe.SubjectInput)) pfe.SubjectInput {
	in := pfe.SubjectInput{Title: "Subject", Description: "Desc", ProblemStatement: "Problem", Objectives: "Goals", Domain: "AI", Capacity: 1}
	for _, m := range mod {
		m(&in)
	}
	return in
}

func capacity(n int) func(*pfe.SubjectInput) { return func(in *pfe.SubjectInput) { in.Capacity = n } }
func title(t string) func(*pfe.SubjectInput) { return func(in *pfe.SubjectInput) { in.Title = t } }

// must fails the test (by panicking, which the test runner reports) when err is not nil.
func must[T any](v T, err error) T {
	if err != nil {
		panic(fmt.Sprintf("unexpected error: %v", err))
	}
	return v
}

// refused asserts err is a *pfe.Error of the given kind and, if not empty, code.
func refused(t *testing.T, err error, kind pfe.Kind, code string) *pfe.Error {
	t.Helper()
	e, ok := pfe.AsError(err)
	if !ok {
		t.Fatalf("expected a refusal, got %v", err)
	}
	if e.Kind != kind || (code != "" && e.Code != code) {
		t.Fatalf("expected kind %d code %q, got kind %d code %q (%s)", kind, code, e.Kind, e.Code, e.Message)
	}
	return e
}

func (f *fixture) draft(teacher pfe.User, mod ...func(*pfe.SubjectInput)) pfe.Subject {
	return must(f.s.CreateSubject(teacher, input(mod...)))
}

func (f *fixture) submitted(teacher pfe.User, mod ...func(*pfe.SubjectInput)) pfe.Subject {
	return must(f.s.SubmitSubject(teacher, f.draft(teacher, mod...).ID))
}

func (f *fixture) underReview(teacher pfe.User, mod ...func(*pfe.SubjectInput)) pfe.Subject {
	return must(f.s.ReviewSubject(f.admin, f.submitted(teacher, mod...).ID))
}

func (f *fixture) validated(teacher pfe.User, mod ...func(*pfe.SubjectInput)) pfe.Subject {
	return must(f.s.DecideSubject(f.admin, f.underReview(teacher, mod...).ID, pfe.DecisionValidate, ""))
}

func (f *fixture) apply(student pfe.User, sb pfe.Subject) pfe.Application {
	return must(f.s.Apply(student, sb.ID, "I am motivated"))
}

func (f *fixture) assign(teacher, student pfe.User, sb pfe.Subject) pfe.Assignment {
	a := f.apply(student, sb)
	must(f.s.DecideApplication(teacher, a.ID, true))
	return must(f.s.Assign(teacher, a.ID))
}

func lastEvent(t *testing.T, f *fixture) string {
	ev := must(f.s.Events(f.admin))
	if len(ev) == 0 {
		t.Fatal("no event emitted")
	}
	return ev[0].Type
}

// ---------- US-01 ----------

func TestUS01_SignIn(t *testing.T) {
	f := setup(t)
	cases := []struct{ email, landing string }{
		{"k.benali@estin.dz", "my-subjects"}, // AC1
		{" A.Mansouri@estin.dz ", "catalog"}, // AC2
		{"admin.pfe@estin.dz", "review"},
	}
	for _, c := range cases {
		_, landing, err := f.s.SignIn(c.email)
		if err != nil || landing != c.landing {
			t.Errorf("%s: got %q, %v; want %q", c.email, landing, err, c.landing)
		}
	}
	// AC3
	for _, email := range []string{"someone@gmail.com", "ghost@estin.dz", ""} {
		_, _, err := f.s.SignIn(email)
		refused(t, err, pfe.KindUnauthorized, "")
	}
	// AC4
	_, err := f.s.SubjectsToReview(f.st1, pfe.ReviewFilter{})
	refused(t, err, pfe.KindForbidden, "")
	_, err = f.s.TeacherSubjects(pfe.User{})
	refused(t, err, pfe.KindUnauthorized, "")
}

// ---------- US-03 ----------

func TestUS03_WriteSubject(t *testing.T) {
	t.Run("AC2 missing required fields are flagged and nothing is saved", func(t *testing.T) {
		f := setup(t)
		_, err := f.s.CreateSubject(f.t1, pfe.SubjectInput{Title: "Only a title"})
		e := refused(t, err, pfe.KindInvalid, "VALIDATION")
		for _, field := range []string{"description", "problemStatement", "objectives"} {
			if e.Details[field] == "" {
				t.Errorf("%s should be flagged", field)
			}
		}
		if _, ok := e.Details["title"]; ok {
			t.Error("title was given and should not be flagged")
		}
		if d := must(f.s.TeacherSubjects(f.t1)); len(d.Subjects) != 0 {
			t.Error("nothing should be saved")
		}
	})
	t.Run("AC3 a complete form creates a Draft", func(t *testing.T) {
		f := setup(t)
		if sb := f.draft(f.t1); sb.Status != pfe.SubjectDraft || !sb.Editable {
			t.Errorf("got %s", sb.Status)
		}
	})
	t.Run("capacity must be 1 or 2", func(t *testing.T) {
		f := setup(t)
		_, err := f.s.CreateSubject(f.t1, input(capacity(3)))
		refused(t, err, pfe.KindInvalid, "VALIDATION")
	})
	t.Run("AC4 a fourth non-rejected subject is blocked (BR1)", func(t *testing.T) {
		f := setup(t)
		for range 3 {
			f.draft(f.t1)
		}
		d := must(f.s.TeacherSubjects(f.t1))
		if d.CanCreate || d.Blocked != "3 subjects maximum" {
			t.Errorf("creation should be blocked, got %+v", d)
		}
		_, err := f.s.CreateSubject(f.t1, input())
		refused(t, err, pfe.KindConflict, "MAX_SUBJECTS")
	})
	t.Run("a rejected subject does not count towards the maximum", func(t *testing.T) {
		f := setup(t)
		must(f.s.DecideSubject(f.admin, f.underReview(f.t1).ID, pfe.DecisionReject, "Out of scope"))
		for range 3 {
			f.draft(f.t1)
		}
	})
}

// ---------- US-04 ----------

func TestUS04_EditSubject(t *testing.T) {
	t.Run("AC1 a draft can be edited", func(t *testing.T) {
		f := setup(t)
		sb := must(f.s.UpdateSubject(f.t1, f.draft(f.t1).ID, input(title("New title"))))
		if sb.Title != "New title" {
			t.Errorf("got %q", sb.Title)
		}
	})
	t.Run("AC2 the reason is shown on a Changes requested subject, which stays editable", func(t *testing.T) {
		f := setup(t)
		sb := f.underReview(f.t1)
		must(f.s.DecideSubject(f.admin, sb.ID, pfe.DecisionChanges, "Clarify objectives"))
		got := must(f.s.TeacherSubject(f.t1, sb.ID))
		if got.DecisionReason != "Clarify objectives" || !got.Editable {
			t.Errorf("got %+v", got)
		}
		must(f.s.UpdateSubject(f.t1, sb.ID, input(title("Clearer"))))
		must(f.s.SubmitSubject(f.t1, sb.ID))
	})
	t.Run("AC3 a submitted subject is read-only", func(t *testing.T) {
		f := setup(t)
		sb := f.submitted(f.t1)
		if must(f.s.TeacherSubject(f.t1, sb.ID)).Editable {
			t.Error("should be read-only")
		}
		_, err := f.s.UpdateSubject(f.t1, sb.ID, input())
		refused(t, err, pfe.KindConflict, "READ_ONLY")
	})
	t.Run("AC4 a draft can be deleted, a submitted one cannot", func(t *testing.T) {
		f := setup(t)
		d, sub := f.draft(f.t1), f.submitted(f.t1)
		if err := f.s.DeleteSubject(f.t1, d.ID); err != nil {
			t.Fatal(err)
		}
		if n := len(must(f.s.TeacherSubjects(f.t1)).Subjects); n != 1 {
			t.Errorf("want 1 subject left, got %d", n)
		}
		refused(t, f.s.DeleteSubject(f.t1, sub.ID), pfe.KindConflict, "NOT_DRAFT")
	})
	t.Run("another teacher cannot touch the subject", func(t *testing.T) {
		f := setup(t)
		_, err := f.s.UpdateSubject(f.t2, f.draft(f.t1).ID, input())
		refused(t, err, pfe.KindForbidden, "")
	})
}

// ---------- US-05 ----------

func TestUS05_SubmitSubjects(t *testing.T) {
	t.Run("AC1/AC3 submitting records the date and emits pfe.subject.submitted", func(t *testing.T) {
		f := setup(t)
		sb := f.submitted(f.t1)
		if sb.Status != pfe.SubjectSubmitted || sb.SubmittedAt == nil {
			t.Errorf("got %+v", sb)
		}
		if ev := lastEvent(t, f); ev != "pfe.subject.submitted" {
			t.Errorf("got %s", ev)
		}
	})
	t.Run("AC2 reminder until 2 subjects are submitted", func(t *testing.T) {
		f := setup(t)
		for i, want := range []bool{true, true, false} {
			if got := must(f.s.TeacherSubjects(f.t1)).Reminder != ""; got != want {
				t.Errorf("after %d submitted: reminder=%v, want %v", i, got, want)
			}
			f.submitted(f.t1)
		}
	})
	t.Run("a submitted subject cannot be submitted again", func(t *testing.T) {
		f := setup(t)
		_, err := f.s.SubmitSubject(f.t1, f.submitted(f.t1).ID)
		refused(t, err, pfe.KindConflict, "INVALID_STATUS")
	})
}

// ---------- US-06 ----------

func TestUS06_DecideSubject(t *testing.T) {
	t.Run("AC1 oldest first, filterable by teacher and domain", func(t *testing.T) {
		clock := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
		f := setup(t, pfe.WithClock(func() time.Time { clock = clock.Add(time.Minute); return clock }))
		a := f.submitted(f.t1, func(in *pfe.SubjectInput) { in.Domain = "AI" })
		b := f.submitted(f.t2, func(in *pfe.SubjectInput) { in.Domain = "Security" })
		ids := func(list []pfe.Subject) (out []int) {
			for _, x := range list {
				out = append(out, x.ID)
			}
			return
		}
		cases := []struct {
			filter pfe.ReviewFilter
			want   []int
		}{
			{pfe.ReviewFilter{}, []int{a.ID, b.ID}},
			{pfe.ReviewFilter{TeacherID: "ens-2"}, []int{b.ID}},
			{pfe.ReviewFilter{Domain: "ai"}, []int{a.ID}},
		}
		for _, c := range cases {
			got := ids(must(f.s.SubjectsToReview(f.admin, c.filter)))
			if len(got) != len(c.want) || (len(got) > 0 && got[0] != c.want[0]) {
				t.Errorf("%+v: got %v want %v", c.filter, got, c.want)
			}
		}
	})
	t.Run("AC2/AC3 opening sets Under review, validating publishes", func(t *testing.T) {
		f := setup(t)
		sb := f.underReview(f.t1)
		if sb.Status != pfe.SubjectUnderReview {
			t.Errorf("got %s", sb.Status)
		}
		if len(must(f.s.Catalog(f.st1, pfe.CatalogFilter{}))) != 0 {
			t.Error("not published yet")
		}
		must(f.s.DecideSubject(f.admin, sb.ID, pfe.DecisionValidate, ""))
		if len(must(f.s.Catalog(f.st1, pfe.CatalogFilter{}))) != 1 {
			t.Error("should be published")
		}
	})
	t.Run("AC4 reject or request changes without a reason is blocked (BR4)", func(t *testing.T) {
		f := setup(t)
		sb := f.underReview(f.t1)
		for _, d := range []pfe.Decision{pfe.DecisionReject, pfe.DecisionChanges} {
			_, err := f.s.DecideSubject(f.admin, sb.ID, d, "   ")
			refused(t, err, pfe.KindInvalid, "REASON_REQUIRED")
		}
	})
	t.Run("deciding before opening is refused", func(t *testing.T) {
		f := setup(t)
		_, err := f.s.DecideSubject(f.admin, f.submitted(f.t1).ID, pfe.DecisionValidate, "")
		refused(t, err, pfe.KindConflict, "INVALID_STATUS")
	})
	t.Run("AC5 the decision is logged and pfe.subject.decided emitted", func(t *testing.T) {
		f := setup(t)
		must(f.s.DecideSubject(f.admin, f.underReview(f.t1).ID, pfe.DecisionReject, "Too broad"))
		h := must(f.s.History(f.admin))[0]
		if h.Author != f.admin.Name || h.OldStatus != "UNDER_REVIEW" || h.NewStatus != "REJECTED" || h.Reason != "Too broad" {
			t.Errorf("got %+v", h)
		}
		if ev := lastEvent(t, f); ev != "pfe.subject.decided" {
			t.Errorf("got %s", ev)
		}
	})
}

// ---------- US-07 ----------

func TestUS07_TrackMySubjects(t *testing.T) {
	f := setup(t)
	sb := f.validated(f.t1, capacity(2))
	f.apply(f.st1, sb)
	got := must(f.s.TeacherSubjects(f.t1)).Subjects[0]
	if got.ApplicationsCount != 1 || got.RemainingPlaces != 2 {
		t.Errorf("got %d applications, %d places", got.ApplicationsCount, got.RemainingPlaces)
	}
}

// ---------- US-08 ----------

func TestUS08_BrowseSubjects(t *testing.T) {
	t.Run("AC1 only published subjects are listed (BR3)", func(t *testing.T) {
		f := setup(t)
		f.draft(f.t1)
		f.submitted(f.t1)
		v := f.validated(f.t2)
		list := must(f.s.Catalog(f.st1, pfe.CatalogFilter{}))
		if len(list) != 1 || list[0].ID != v.ID {
			t.Errorf("got %+v", list)
		}
	})
	t.Run("AC2 the sheet shows the supervisor and places", func(t *testing.T) {
		f := setup(t)
		got := must(f.s.CatalogSubject(f.st1, f.validated(f.t1).ID))
		if got.Supervisor.Name != "Karim Benali" || got.RemainingPlaces != 1 {
			t.Errorf("got %+v", got)
		}
	})
	t.Run("AC3 a closed subject is full and cannot be applied to", func(t *testing.T) {
		f := setup(t)
		v := f.validated(f.t1)
		f.assign(f.t1, f.st1, v)
		got := must(f.s.CatalogSubject(f.st2, v.ID))
		if !got.Full || got.CanApply {
			t.Errorf("got %+v", got)
		}
		_, err := f.s.Apply(f.st2, v.ID, "x")
		refused(t, err, pfe.KindConflict, "SUBJECT_FULL")
	})
	t.Run("search by text", func(t *testing.T) {
		f := setup(t)
		f.validated(f.t1, title("Smart parking"))
		f.validated(f.t2, title("Library loans"))
		if n := len(must(f.s.Catalog(f.st1, pfe.CatalogFilter{Query: "PARK"}))); n != 1 {
			t.Errorf("got %d", n)
		}
	})
	t.Run("a draft is hidden even by id", func(t *testing.T) {
		f := setup(t)
		_, err := f.s.CatalogSubject(f.st1, f.draft(f.t1).ID)
		refused(t, err, pfe.KindNotFound, "")
	})
}

// ---------- US-10 ----------

func TestUS10_Apply(t *testing.T) {
	t.Run("AC1 creates a Pending application", func(t *testing.T) {
		f := setup(t)
		if a := f.apply(f.st1, f.validated(f.t1)); a.Status != pfe.ApplicationPending {
			t.Errorf("got %s", a.Status)
		}
	})
	t.Run("a motivation message is required", func(t *testing.T) {
		f := setup(t)
		_, err := f.s.Apply(f.st1, f.validated(f.t1).ID, " ")
		refused(t, err, pfe.KindInvalid, "VALIDATION")
	})
	t.Run("AC2 no duplicate", func(t *testing.T) {
		f := setup(t)
		v := f.validated(f.t1)
		f.apply(f.st1, v)
		_, err := f.s.Apply(f.st1, v.ID, "again")
		refused(t, err, pfe.KindConflict, "DUPLICATE")
	})
	t.Run("AC3 at most 3 active applications (BR7)", func(t *testing.T) {
		f := setup(t)
		for _, teacher := range []pfe.User{f.t1, f.t1, f.t1} {
			f.apply(f.st1, f.validated(teacher))
		}
		_, err := f.s.Apply(f.st1, f.validated(f.t2).ID, "x")
		e := refused(t, err, pfe.KindConflict, "MAX_APPLICATIONS")
		if !strings.Contains(e.Message, "3 applications maximum") {
			t.Errorf("got %q", e.Message)
		}
	})
	t.Run("AC4 an assigned student cannot apply (BR6)", func(t *testing.T) {
		f := setup(t)
		f.assign(f.t1, f.st1, f.validated(f.t1))
		_, err := f.s.Apply(f.st1, f.validated(f.t2).ID, "x")
		refused(t, err, pfe.KindConflict, "ALREADY_ASSIGNED")
	})
}

// ---------- US-11 ----------

func TestUS11_TrackAndWithdraw(t *testing.T) {
	t.Run("AC1/AC2/AC3 list, withdraw, no withdraw afterwards", func(t *testing.T) {
		f := setup(t)
		a := f.apply(f.st1, f.validated(f.t1))
		if list := must(f.s.MyApplications(f.st1)); len(list) != 1 || !list[0].CanWithdraw || list[0].SubjectTitle == "" {
			t.Fatalf("got %+v", list)
		}
		if w := must(f.s.Withdraw(f.st1, a.ID)); w.Status != pfe.ApplicationWithdrawn {
			t.Errorf("got %s", w.Status)
		}
		if must(f.s.MyApplications(f.st1))[0].CanWithdraw {
			t.Error("no withdraw after withdrawal")
		}
		_, err := f.s.Withdraw(f.st1, a.ID)
		refused(t, err, pfe.KindConflict, "INVALID_STATUS")
	})
	t.Run("someone else's application", func(t *testing.T) {
		f := setup(t)
		_, err := f.s.Withdraw(f.st2, f.apply(f.st1, f.validated(f.t1)).ID)
		refused(t, err, pfe.KindForbidden, "")
	})
	t.Run("can apply again after withdrawing", func(t *testing.T) {
		f := setup(t)
		v := f.validated(f.t1)
		must(f.s.Withdraw(f.st1, f.apply(f.st1, v).ID))
		f.apply(f.st1, v)
	})
}

// ---------- US-12 ----------

func TestUS12_ViewApplications(t *testing.T) {
	t.Run("AC2/AC3 applicant details and status filter", func(t *testing.T) {
		f := setup(t)
		v := f.validated(f.t1, capacity(2))
		f.apply(f.st1, v)
		must(f.s.DecideApplication(f.t1, f.apply(f.st2, v).ID, false))
		_, all := must2(t)(f.s.SubjectApplications(f.t1, v.ID, ""))
		if len(all) != 2 || all[0].Student.Program != "ING" || all[0].Student.Group == "" {
			t.Errorf("got %+v", all)
		}
		_, rejected := must2(t)(f.s.SubjectApplications(f.t1, v.ID, pfe.ApplicationRejected))
		if len(rejected) != 1 {
			t.Errorf("got %d", len(rejected))
		}
	})
	t.Run("AC4 another teacher's subject is forbidden", func(t *testing.T) {
		f := setup(t)
		_, _, err := f.s.SubjectApplications(f.t2, f.validated(f.t1).ID, "")
		refused(t, err, pfe.KindForbidden, "")
	})
}

func must2(t *testing.T) func(pfe.Subject, []pfe.Application, error) (pfe.Subject, []pfe.Application) {
	return func(s pfe.Subject, a []pfe.Application, err error) (pfe.Subject, []pfe.Application) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		return s, a
	}
}

// ---------- US-13 ----------

func TestUS13_AcceptOrReject(t *testing.T) {
	t.Run("AC1 rejecting notifies the student", func(t *testing.T) {
		f := setup(t)
		a := must(f.s.DecideApplication(f.t1, f.apply(f.st1, f.validated(f.t1)).ID, false))
		if a.Status != pfe.ApplicationRejected || lastEvent(t, f) != "pfe.application.decided" {
			t.Errorf("got %+v", a)
		}
	})
	t.Run("AC2 accepting", func(t *testing.T) {
		f := setup(t)
		if a := must(f.s.DecideApplication(f.t1, f.apply(f.st1, f.validated(f.t1)).ID, true)); a.Status != pfe.ApplicationAccepted {
			t.Errorf("got %s", a.Status)
		}
	})
	t.Run("AC3 no free place blocks acceptance (BR8)", func(t *testing.T) {
		f := setup(t)
		v := f.validated(f.t1)
		other := f.apply(f.st2, v)
		f.assign(f.t1, f.st1, v)
		_, err := f.s.DecideApplication(f.t1, other.ID, true)
		refused(t, err, pfe.KindConflict, "SUBJECT_FULL")
	})
	t.Run("another teacher cannot decide", func(t *testing.T) {
		f := setup(t)
		_, err := f.s.DecideApplication(f.t2, f.apply(f.st1, f.validated(f.t1)).ID, true)
		refused(t, err, pfe.KindForbidden, "")
	})
}

// ---------- US-14 ----------

func TestUS14_Assign(t *testing.T) {
	t.Run("AC1/AC3/AC4/AC5 assignment, auto-withdraw, close, event and log", func(t *testing.T) {
		f := setup(t)
		v, other := f.validated(f.t1), f.validated(f.t2)
		otherApp := f.apply(f.st1, other)
		as := f.assign(f.t1, f.st1, v)
		if as.AssignedAt.IsZero() {
			t.Error("assignment date missing")
		}
		for _, a := range must(f.s.MyApplications(f.st1)) {
			if a.ID == otherApp.ID && a.Status != pfe.ApplicationWithdrawn {
				t.Errorf("other application should be withdrawn, got %s", a.Status)
			}
		}
		if s := must(f.s.TeacherSubject(f.t1, v.ID)); s.Status != pfe.SubjectClosed {
			t.Errorf("subject should be closed, got %s", s.Status)
		}
		if lastEvent(t, f) != "pfe.assignment.created" {
			t.Error("event missing")
		}
		found := false
		for _, h := range must(f.s.History(f.admin)) {
			found = found || h.Action == "ASSIGN"
		}
		if !found {
			t.Error("assignment not logged")
		}
	})
	t.Run("AC2 already assigned elsewhere is blocked, naming the subject (BR9)", func(t *testing.T) {
		f := setup(t)
		a, b := f.validated(f.t1, title("First subject")), f.validated(f.t2)
		appA, appB := f.apply(f.st1, a), f.apply(f.st1, b)
		must(f.s.DecideApplication(f.t1, appA.ID, true))
		must(f.s.DecideApplication(f.t2, appB.ID, true))
		must(f.s.Assign(f.t1, appA.ID))
		_, err := f.s.Assign(f.t2, appB.ID)
		if e := refused(t, err, pfe.KindConflict, "ALREADY_ASSIGNED"); !strings.Contains(e.Message, "First subject") {
			t.Errorf("message should name the subject: %q", e.Message)
		}
	})
	t.Run("a pair subject closes on the second assignment", func(t *testing.T) {
		f := setup(t)
		v := f.validated(f.t1, capacity(2))
		f.assign(f.t1, f.st1, v)
		if must(f.s.TeacherSubject(f.t1, v.ID)).Status != pfe.SubjectValidated {
			t.Error("should still be open")
		}
		f.assign(f.t1, f.st3, v)
		if must(f.s.TeacherSubject(f.t1, v.ID)).Status != pfe.SubjectClosed {
			t.Error("should be closed")
		}
	})
	t.Run("a pending application cannot be assigned", func(t *testing.T) {
		f := setup(t)
		_, err := f.s.Assign(f.t1, f.apply(f.st1, f.validated(f.t1)).ID)
		refused(t, err, pfe.KindConflict, "INVALID_STATUS")
	})
	t.Run("the assigned application is marked", func(t *testing.T) {
		f := setup(t)
		v := f.validated(f.t1)
		f.assign(f.t1, f.st1, v)
		_, apps := must2(t)(f.s.SubjectApplications(f.t1, v.ID, ""))
		if !apps[0].Assigned {
			t.Error("should be marked assigned")
		}
	})
}

// ---------- US-15 ----------

func TestUS15_MyAssignment(t *testing.T) {
	t.Run("AC1 assigned student sees subject, supervisor and date", func(t *testing.T) {
		f := setup(t)
		f.assign(f.t1, f.st1, f.validated(f.t1))
		got := must(f.s.AssignmentOf(f.st1, ""))
		if !got.Assigned || got.Supervisor.Email != "k.benali@estin.dz" || got.AssignedAt.IsZero() {
			t.Errorf("got %+v", got)
		}
	})
	t.Run("AC2 unassigned student is invited to the catalog", func(t *testing.T) {
		f := setup(t)
		if got := must(f.s.AssignmentOf(f.st1, "")); got.Assigned || !strings.Contains(got.Message, "catalog") {
			t.Errorf("got %+v", got)
		}
	})
	t.Run("privacy", func(t *testing.T) {
		f := setup(t)
		f.assign(f.t1, f.st1, f.validated(f.t1))
		_, err := f.s.AssignmentOf(f.st2, f.st1.ID)
		refused(t, err, pfe.KindForbidden, "")
		_, err = f.s.AssignmentOf(f.t2, f.st1.ID)
		refused(t, err, pfe.KindForbidden, "")
		must(f.s.AssignmentOf(f.t1, f.st1.ID))
		must(f.s.AssignmentOf(f.admin, f.st1.ID))
	})
}

// ---------- monitoring ----------
