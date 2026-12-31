package pfe_test

import (
	"slices"
	"testing"

	"gis-estin/pfe/pfe"
)

func waiting(o pfe.Overview, st pfe.User) *pfe.WaitingStudent {
	i := slices.IndexFunc(o.StudentsWithoutSubject, func(w pfe.WaitingStudent) bool { return w.ID == st.ID })
	if i < 0 {
		return nil
	}
	return &o.StudentsWithoutSubject[i]
}

func row(t *testing.T, r pfe.Report, st pfe.User) pfe.ReportRow {
	t.Helper()
	i := slices.IndexFunc(r.Rows, func(x pfe.ReportRow) bool { return x.Student.ID == st.ID })
	if i < 0 {
		t.Fatalf("%s is not in the report", st.Name)
	}
	return r.Rows[i]
}

// ---------- US-16 ----------

func TestUS16_AssignmentOverview(t *testing.T) {
	t.Run("AC1 each subject with supervisor, capacity and students", func(t *testing.T) {
		f := setup(t)
		f.assign(f.t1, f.st1, f.validated(f.t1, capacity(2)))
		f.draft(f.t2)
		o := must(f.s.Overview(f.admin, ""))
		if len(o.Projects) != 2 || o.AssignedCount != 1 {
			t.Fatalf("got %d projects, %d assigned", len(o.Projects), o.AssignedCount)
		}
		p := o.Projects[0]
		if p.Supervisor.Name != "Karim Benali" || p.Capacity != 2 || len(p.Students) != 1 || p.Students[0].ID != f.st1.ID {
			t.Errorf("got %+v", p)
		}
	})
	t.Run("AC2 search by student name or ID", func(t *testing.T) {
		f := setup(t)
		f.assign(f.t1, f.st1, f.validated(f.t1, title("Mine")))
		f.validated(f.t2, title("Other"))
		for _, q := range []string{"mansouri", " AMINA ", "2021-0142"} {
			o := must(f.s.Overview(f.admin, q))
			if len(o.Projects) != 1 || o.Projects[0].Title != "Mine" {
				t.Errorf("search %q: %d projects", q, len(o.Projects))
			}
		}
		if o := must(f.s.Overview(f.admin, "nobody")); len(o.Projects) != 0 || len(o.SubjectsWithoutApplication) != 1 {
			t.Errorf("the search must filter the projects only: %+v", o)
		}
	})
	// AC3 is in monitoring_internal_test.go: BR8 makes it impossible from here.
	t.Run("administrator only", func(t *testing.T) {
		f := setup(t)
		for _, u := range []pfe.User{f.t1, f.st1} {
			_, err := f.s.Overview(u, "")
			refused(t, err, pfe.KindForbidden, "")
		}
	})
}

// ---------- US-17 ----------

func TestUS17_WhoNeedsAttention(t *testing.T) {
	t.Run("AC1 students without a subject, with their active applications", func(t *testing.T) {
		f := setup(t)
		f.assign(f.t1, f.st1, f.validated(f.t1))
		f.apply(f.st2, f.validated(f.t2))
		o := must(f.s.Overview(f.admin, ""))
		if waiting(o, f.st1) != nil {
			t.Error("an assigned student must not be listed")
		}
		if w := waiting(o, f.st2); w == nil || w.ActiveApplications != 1 {
			t.Errorf("student who applied: %+v", w)
		}
		if w := waiting(o, f.st3); w == nil || w.ActiveApplications != 0 {
			t.Errorf("student who did not apply: %+v", w)
		}
		if len(o.StudentsWithoutSubject)+o.AssignedCount != o.StudentsCount {
			t.Errorf("%d waiting + %d assigned, %d students", len(o.StudentsWithoutSubject), o.AssignedCount, o.StudentsCount)
		}
	})
	t.Run("AC2 open subjects without an active application", func(t *testing.T) {
		f := setup(t)
		sb := f.validated(f.t1)
		f.draft(f.t2) // not open to students: not listed
		listed := func() int { return len(must(f.s.Overview(f.admin, "")).SubjectsWithoutApplication) }
		if listed() != 1 {
			t.Fatal("a subject nobody applied to must be listed")
		}
		a := f.apply(f.st1, sb)
		if listed() != 0 {
			t.Error("a subject with an application must not be listed")
		}
		must(f.s.Withdraw(f.st1, a.ID))
		if listed() != 1 {
			t.Error("a withdrawn application does not count")
		}
	})
}

// ---------- US-18 ----------

func TestUS18_AssignmentReport(t *testing.T) {
	t.Run("AC1 one row per student with status, subject, supervisor and date", func(t *testing.T) {
		f := setup(t)
		f.assign(f.t1, f.st1, f.validated(f.t1, title("QR")))
		f.apply(f.st2, f.validated(f.t2))
		r := must(f.s.Report(f.admin, pfe.ReportFilter{}))
		if n := must(f.s.Overview(f.admin, "")).StudentsCount; len(r.Rows) != n {
			t.Errorf("%d rows for %d students", len(r.Rows), n)
		}
		got := row(t, r, f.st1)
		if got.Status != pfe.ReportAssigned || got.Subject != "QR" || got.Supervisor.Name != "Karim Benali" || got.AssignedAt == nil || got.Student.StudentID == "" || got.Student.Program == "" {
			t.Errorf("assigned: %+v", got)
		}
		if got := row(t, r, f.st2); got.Status != pfe.ReportPending || got.Supervisor != nil {
			t.Errorf("pending: %+v", got)
		}
		if got := row(t, r, f.st3); got.Status != pfe.ReportUnassigned {
			t.Errorf("unassigned: %+v", got)
		}
	})
	t.Run("AC2 filter by program, specialty, group or teacher", func(t *testing.T) {
		f := setup(t)
		f.assign(f.t1, f.st1, f.validated(f.t1))
		for name, c := range map[string]struct {
			filter pfe.ReportFilter
			keep   func(pfe.ReportRow) bool
		}{
			"program":   {pfe.ReportFilter{Program: "Master"}, func(r pfe.ReportRow) bool { return r.Student.Program == "Master" }},
			"specialty": {pfe.ReportFilter{Specialty: "Cybersecurity"}, func(r pfe.ReportRow) bool { return r.Student.Specialty == "Cybersecurity" }},
			"group":     {pfe.ReportFilter{Group: "G1"}, func(r pfe.ReportRow) bool { return r.Student.Group == "G1" }},
			"teacher":   {pfe.ReportFilter{TeacherID: f.t1.ID}, func(r pfe.ReportRow) bool { return r.Student.ID == f.st1.ID }},
			"combined":  {pfe.ReportFilter{Program: "ING", Group: "G2"}, func(r pfe.ReportRow) bool { return r.Student.Program == "ING" && r.Student.Group == "G2" }},
		} {
			want := 0
			for _, r := range must(f.s.Report(f.admin, pfe.ReportFilter{})).Rows {
				if c.keep(r) {
					want++
				}
			}
			got := must(f.s.Report(f.admin, c.filter)).Rows
			if want == 0 || len(got) != want || slices.ContainsFunc(got, func(r pfe.ReportRow) bool { return !c.keep(r) }) {
				t.Errorf("%s: %d rows, want %d", name, len(got), want)
			}
		}
	})
	// AC3 (the file has exactly the displayed rows) is in api/report_test.go.
	t.Run("administrator only", func(t *testing.T) {
		f := setup(t)
		_, err := f.s.Report(f.t1, pfe.ReportFilter{})
		refused(t, err, pfe.KindForbidden, "")
	})
}

// ---------- US-09 ----------

func TestUS09_SearchSubjects(t *testing.T) {
	f := setup(t)
	f.validated(f.t1, func(in *pfe.SubjectInput) {
		in.Title, in.Domain, in.Technologies = "Smart parking", "Internet of things", "ESP32, MQTT"
	})
	f.validated(f.t2, func(in *pfe.SubjectInput) {
		in.Title, in.Domain, in.Technologies = "Exam marking", "Vision", "Python"
	})
	for name, q := range map[string]string{"AC1 title": "PARKING", "AC2 domain": "internet of", "AC3 technology": "mqtt", "AC4 teacher": "benali"} {
		t.Run(name, func(t *testing.T) {
			if got := must(f.s.Catalog(f.st1, pfe.CatalogFilter{Query: q})); len(got) != 1 || got[0].Title != "Smart parking" {
				t.Errorf("search %q: %d subjects", q, len(got))
			}
		})
	}
}

// ---------- US-32 ----------

func TestUS32_History(t *testing.T) {
	t.Run("AC1 every step is recorded, newest first", func(t *testing.T) {
		f := setup(t)
		f.assign(f.t1, f.st1, f.validated(f.t1, capacity(2)))
		var actions []string
		for _, h := range must(f.s.History(f.admin)) {
			actions = append(actions, h.Action)
			if h.Author == "" || h.Label == "" || h.Date.IsZero() {
				t.Errorf("incomplete entry: %+v", h)
			}
		}
		want := []string{"ASSIGN", "DECIDE", "APPLY", "DECIDE", "REVIEW", "SUBMIT", "CREATE"}
		if !slices.Equal(actions, want) {
			t.Errorf("got %v, want %v", actions, want)
		}
	})
	t.Run("AC2 administrator only", func(t *testing.T) {
		f := setup(t)
		_, err := f.s.History(f.t1)
		refused(t, err, pfe.KindForbidden, "")
	})
}
