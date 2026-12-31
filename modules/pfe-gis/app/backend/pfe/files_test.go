package pfe_test

import (
	"bytes"
	"slices"
	"strings"
	"testing"
	"time"

	"gis-estin/pfe/demo"
	"gis-estin/pfe/pfe"
)

var pdf = demo.PDF("Test")

// clock is a time the test can move.
type clock struct{ now time.Time }

func at(date string) *clock {
	return &clock{must(time.Parse("2006-01-02 15:04 -0700", date+" +0100"))}
}

func (c *clock) option() pfe.Option { return pfe.WithClock(func() time.Time { return c.now }) }

func (f *fixture) user(id string) pfe.User { u, _ := f.s.User(id); return u }

// assigned gives a student a PFE with t1, and returns its file number.
func (f *fixture) assigned(student pfe.User) int {
	return f.assign(f.t1, student, f.validated(f.t1, title("PFE of "+student.Name))).ID
}

func (f *fixture) upload(by pfe.User, file int, typ pfe.DocumentType) pfe.File {
	return must(f.s.UploadDocument(by, file, typ, "document.pdf", pdf))
}

func (f *fixture) completed(student pfe.User) int {
	id := f.assigned(student)
	f.upload(f.t1, id, pfe.DocumentAuthorization)
	f.upload(student, id, pfe.DocumentThesis)
	f.upload(student, id, pfe.DocumentPlagiarism)
	return id
}

// form is a valid defense of a file supervised by ens-1.
func form(file int, mod ...func(*pfe.DefenseInput)) pfe.DefenseInput {
	in := pfe.DefenseInput{AssignmentID: file, Date: "2027-06-12", Slot: "10:00", Room: "Amphi A", President: "ens-2", Members: []string{"ens-3", "ens-4"}}
	for _, m := range mod {
		m(&in)
	}
	return in
}

func missing(f pfe.File) string {
	var out []string
	for _, m := range f.Missing {
		out = append(out, string(m.Type)+":"+m.Expected)
	}
	return strings.Join(out, " ")
}

func events(f *fixture) []string {
	var out []string
	for _, e := range must(f.s.Events(f.admin)) {
		out = append(out, e.Type)
	}
	return out
}

// ---------- US-19 ----------

func TestUS19_UploadAuthorization(t *testing.T) {
	c := at("2027-05-10 09:00")
	f := setup(t, c.option())
	id := f.assigned(f.st1)
	t.Run("AC2 only the supervisor (BR10)", func(t *testing.T) {
		for _, u := range []pfe.User{f.t2, f.st1, f.admin} {
			_, err := f.s.UploadDocument(u, id, pfe.DocumentAuthorization, "a.pdf", pdf)
			refused(t, err, pfe.KindForbidden, "")
		}
	})
	t.Run("AC3 PDF only, 10 MB at most (BR12)", func(t *testing.T) {
		big := append(bytes.Clone(pdf), make([]byte, pfe.MaxDocumentSize)...)
		_, err := f.s.UploadDocument(f.t1, id, pfe.DocumentAuthorization, "a.pdf", big)
		refused(t, err, pfe.KindInvalid, "FILE_TOO_LARGE")
		for _, content := range []string{"", "PK a Word file"} {
			_, err = f.s.UploadDocument(f.t1, id, pfe.DocumentAuthorization, "renamed.pdf", []byte(content))
			refused(t, err, pfe.KindInvalid, "NOT_A_PDF")
		}
		_, err = f.s.UploadDocument(f.t1, id, pfe.DocumentAuthorization, "a.pdf", big[:pfe.MaxDocumentSize])
		if err != nil {
			t.Errorf("exactly 10 MB must be accepted: %v", err)
		}
	})
	t.Run("AC1 saved with date and author, AC4 student notified once", func(t *testing.T) {
		f := setup(t, c.option())
		id := f.assigned(f.st1)
		d := f.upload(f.t1, id, pfe.DocumentAuthorization).Documents[0]
		if d.UploadedBy != f.t1.Name || !d.UploadedAt.Equal(c.now) || d.Version != 1 || d.Size != len(pdf) {
			t.Errorf("got %+v", d)
		}
		if lastEvent(t, f) != "pfe.document.expected" {
			t.Errorf("event %s", lastEvent(t, f))
		}
		if mine := must(f.s.AssignmentOf(f.st1, "")); !slices.Equal(mine.File.CanUpload, []pfe.DocumentType{pfe.DocumentThesis, pfe.DocumentPlagiarism}) {
			t.Errorf("the student can upload %v", mine.File.CanUpload)
		}
		f.upload(f.t1, id, pfe.DocumentAuthorization)
		if n := len(slices.DeleteFunc(events(f), func(e string) bool { return e != "pfe.document.expected" })); n != 1 {
			t.Errorf("%d notifications", n)
		}
	})
	t.Run("a teacher sees only their own students", func(t *testing.T) {
		if n := len(must(f.s.Files(f.t1, pfe.FilesAll))); n != 1 {
			t.Errorf("supervisor: %d files", n)
		}
		if n := len(must(f.s.Files(f.t2, pfe.FilesAll))); n != 0 {
			t.Errorf("other teacher: %d files", n)
		}
	})
	t.Run("unknown file or document type", func(t *testing.T) {
		_, err := f.s.UploadDocument(f.t1, 99, pfe.DocumentAuthorization, "a.pdf", pdf)
		refused(t, err, pfe.KindNotFound, "")
		_, err = f.s.UploadDocument(f.t1, id, pfe.DocumentReport, "a.pdf", pdf)
		refused(t, err, pfe.KindInvalid, "")
	})
}

// ---------- US-20 ----------

func TestUS20_UploadThesisAndPlagiarismReport(t *testing.T) {
	f := setup(t)
	id := f.assigned(f.st1)
	t.Run("AC1 not before the authorization (BR11)", func(t *testing.T) {
		if mine := must(f.s.AssignmentOf(f.st1, "")); len(mine.File.CanUpload) != 0 {
			t.Errorf("can upload %v", mine.File.CanUpload)
		}
		_, err := f.s.UploadDocument(f.st1, id, pfe.DocumentThesis, "t.pdf", pdf)
		refused(t, err, pfe.KindConflict, "AUTHORIZATION_MISSING")
	})
	t.Run("AC2 then both, AC3 the file becomes complete", func(t *testing.T) {
		f.upload(f.t1, id, pfe.DocumentAuthorization)
		if file := f.upload(f.st1, id, pfe.DocumentThesis); file.Complete || missing(file) != "PLAGIARISM:student" {
			t.Errorf("complete %v, missing %s", file.Complete, missing(file))
		}
		if file := f.upload(f.st1, id, pfe.DocumentPlagiarism); !file.Complete || len(file.Documents) != 3 {
			t.Errorf("complete %v with %d documents", file.Complete, len(file.Documents))
		}
		if lastEvent(t, f) != "pfe.file.complete" {
			t.Errorf("event %s", lastEvent(t, f))
		}
	})
	t.Run("BR12 a replacement is a new version, and the old one is kept", func(t *testing.T) {
		old := must(f.s.AssignmentOf(f.st1, "")).File.Documents[1]
		file := must(f.s.UploadDocument(f.st1, id, pfe.DocumentThesis, `C:\work\thèse "v2".PDF`, demo.PDF("Version 2")))
		i := slices.IndexFunc(file.Documents, func(d pfe.Document) bool { return d.Type == pfe.DocumentThesis })
		if d := file.Documents[i]; d.Version != 2 || d.FileName != "thèse v2.pdf" {
			t.Errorf("got %+v", d)
		}
		if _, content, err := f.s.OpenDocument(f.st1, old.ID); err != nil || !bytes.Equal(content, pdf) {
			t.Errorf("version 1 is lost: %v", err)
		}
	})
	t.Run("another student is refused", func(t *testing.T) {
		_, err := f.s.UploadDocument(f.st2, id, pfe.DocumentThesis, "t.pdf", pdf)
		refused(t, err, pfe.KindForbidden, "")
	})
	t.Run("BR12 locked once the defense is scheduled", func(t *testing.T) {
		c := at("2027-06-01 09:00")
		f := setup(t, c.option())
		id := f.completed(f.st1)
		must(f.s.ScheduleDefense(f.admin, form(id)))
		_, err := f.s.UploadDocument(f.st1, id, pfe.DocumentThesis, "t.pdf", pdf)
		refused(t, err, pfe.KindConflict, "FILE_LOCKED")
		if mine := must(f.s.AssignmentOf(f.st1, "")); len(mine.File.CanUpload) != 0 || mine.File.Defense == nil {
			t.Errorf("got %+v", mine.File)
		}
	})
	t.Run("only the people concerned open a document", func(t *testing.T) {
		c := at("2027-06-01 09:00")
		f := setup(t, c.option())
		id := f.completed(f.st1)
		doc := must(f.s.Files(f.admin, pfe.FilesAll))[0].Documents[1].ID
		open := func(u pfe.User) error { _, _, err := f.s.OpenDocument(u, doc); return err }
		for _, u := range []pfe.User{f.admin, f.t1, f.st1} {
			if err := open(u); err != nil {
				t.Errorf("%s: %v", u.Name, err)
			}
		}
		for _, u := range []pfe.User{f.t2, f.st2} {
			refused(t, open(u), pfe.KindForbidden, "")
		}
		must(f.s.ScheduleDefense(f.admin, form(id)))
		if err := open(f.t2); err != nil {
			t.Errorf("the jury must read the thesis: %v", err)
		}
		_, _, err := f.s.OpenDocument(f.admin, 99)
		refused(t, err, pfe.KindNotFound, "")
	})
}

// ---------- US-21 ----------

func TestUS21_TrackFiles(t *testing.T) {
	f := setup(t)
	f.completed(f.st1)
	second := f.assign(f.t2, f.st2, f.validated(f.t2)).ID
	third := f.assign(f.t2, f.st3, f.validated(f.t2)).ID
	f.upload(f.t2, third, pfe.DocumentAuthorization)
	t.Run("AC1 + AC2 what is missing, and who must upload it", func(t *testing.T) {
		want := map[string]string{f.st1.ID: "", f.st2.ID: "AUTHORIZATION:supervisor THESIS:student PLAGIARISM:student", f.st3.ID: "THESIS:student PLAGIARISM:student"}
		files := must(f.s.Files(f.admin, pfe.FilesAll))
		if len(files) != 3 {
			t.Fatalf("%d files", len(files))
		}
		for _, x := range files {
			if missing(x) != want[x.Student.ID] || x.Complete != (want[x.Student.ID] == "") {
				t.Errorf("%s: complete %v, missing %q", x.Student.Name, x.Complete, missing(x))
			}
		}
	})
	t.Run("AC3 complete or incomplete", func(t *testing.T) {
		if x := must(f.s.Files(f.admin, pfe.FilesComplete)); len(x) != 1 || x[0].Student.ID != f.st1.ID {
			t.Errorf("complete: %+v", x)
		}
		if x := must(f.s.Files(f.admin, pfe.FilesIncomplete)); len(x) != 2 {
			t.Errorf("incomplete: %d", len(x))
		}
	})
	t.Run("not for students", func(t *testing.T) {
		_, err := f.s.Files(f.st1, pfe.FilesAll)
		refused(t, err, pfe.KindForbidden, "")
	})
	_ = second
}

// ---------- US-24 ----------

func TestUS24_ScheduleDefense(t *testing.T) {
	c := at("2027-06-01 09:00")
	f := setup(t, c.option())
	id := f.completed(f.st1)
	t.Run("AC1 blocked while a document is missing (BR13)", func(t *testing.T) {
		other := f.assigned(f.st2)
		_, err := f.s.ScheduleDefense(f.admin, form(other))
		if e := refused(t, err, pfe.KindConflict, "FILE_INCOMPLETE"); !strings.Contains(e.Message, "defense authorization (supervisor), thesis (student)") {
			t.Errorf("message %q", e.Message)
		}
	})
	t.Run("AC2 the form knows the student, subject and supervisor", func(t *testing.T) {
		x := must(f.s.DefenseForm(f.admin, id))
		if x.File.Student.ID != f.st1.ID || x.File.Subject != "PFE of "+f.st1.Name || x.File.Supervisor.ID != f.t1.ID {
			t.Errorf("got %+v", x.File)
		}
		if len(x.Teachers) != 4 || slices.ContainsFunc(x.Teachers, func(p pfe.Person) bool { return p.ID == f.t1.ID }) {
			t.Errorf("the supervisor must not be proposed for the jury: %+v", x.Teachers)
		}
	})
	t.Run("AC3 the jury is 3 different teachers with a president (BR14)", func(t *testing.T) {
		for name, jury := range map[string][]string{
			"two teachers": {"ens-2", "ens-3"}, "four teachers": {"ens-2", "ens-3", "ens-4", "ens-5"}, "twice the same": {"ens-2", "ens-3", "ens-3"},
			"no president": {"", "ens-2", "ens-3", "ens-4"}, "the supervisor": {"ens-1", "ens-2", "ens-3"}, "a student": {"ens-2", "ens-3", "etu-4"}, "unknown": {"ens-2", "ens-3", "x"},
		} {
			_, err := f.s.ScheduleDefense(f.admin, form(id, func(in *pfe.DefenseInput) { in.President, in.Members = jury[0], jury[1:] }))
			if e, ok := pfe.AsError(err); !ok || e.Code != "INVALID_JURY" {
				t.Errorf("%s: got %v", name, err)
			}
		}
	})
	t.Run("a real, future date and a real room", func(t *testing.T) {
		for want, mod := range map[string]func(*pfe.DefenseInput){
			"INVALID_DATE": func(in *pfe.DefenseInput) { in.Date = "2027-05-31" },
			"INVALID_ROOM": func(in *pfe.DefenseInput) { in.Room = "Garden" },
		} {
			_, err := f.s.ScheduleDefense(f.admin, form(id, mod))
			refused(t, err, pfe.KindInvalid, want)
		}
		for _, mod := range []func(*pfe.DefenseInput){
			func(in *pfe.DefenseInput) { in.Date = "2027-02-30" }, func(in *pfe.DefenseInput) { in.Slot = "12:30" },
			func(in *pfe.DefenseInput) { in.Date = "" }, func(in *pfe.DefenseInput) { in.Date, in.Slot = "2027-06-01", "09:00" },
		} {
			_, err := f.s.ScheduleDefense(f.admin, form(id, mod))
			refused(t, err, pfe.KindInvalid, "INVALID_DATE")
		}
	})
	t.Run("administrator only", func(t *testing.T) {
		for _, u := range []pfe.User{f.t1, f.st1} {
			_, err := f.s.ScheduleDefense(u, form(id))
			refused(t, err, pfe.KindForbidden, "")
			_, err = f.s.DefenseForm(u, id)
			refused(t, err, pfe.KindForbidden, "")
		}
	})
	t.Run("AC4 scheduled, and everyone concerned sees it", func(t *testing.T) {
		d := must(f.s.ScheduleDefense(f.admin, form(id, func(in *pfe.DefenseInput) { in.Notes = " Projector needed " })))
		if d.Status != pfe.DefenseScheduled || d.End != "11:00" || len(d.Jury) != 3 || !d.Jury[0].President || d.Jury[0].ID != "ens-2" || d.Notes != "Projector needed" {
			t.Errorf("got %+v", d)
		}
		if lastEvent(t, f) != "pfe.defense.scheduled" {
			t.Errorf("event %s", lastEvent(t, f))
		}
		for id, n := range map[string]int{"adm-1": 1, "ens-1": 1, "ens-2": 1, "ens-3": 1, "ens-5": 0} {
			if got := len(must(f.s.Defenses(f.user(id)))); got != n {
				t.Errorf("%s sees %d defenses", id, got)
			}
		}
		if mine := must(f.s.AssignmentOf(f.st1, "")).File.Defense; mine == nil || mine.Room != "Amphi A" || mine.Notes != "" {
			t.Errorf("the student sees %+v", mine)
		}
		_, err := f.s.ScheduleDefense(f.admin, form(id))
		refused(t, err, pfe.KindConflict, "ALREADY_SCHEDULED")
	})
}

// ---------- US-25 ----------

func TestUS25_DetectConflicts(t *testing.T) {
	c := at("2027-06-01 09:00")
	f := setup(t, c.option())
	must(f.s.ScheduleDefense(f.admin, form(f.completed(f.st1)))) // ens-1 supervises; ens-2, 3 and 4 on the jury, Amphi A at 10:00
	id := f.completed(f.st2)                                     // also supervised by ens-1
	other := f.assign(f.user("ens-5"), f.st3, f.validated(f.user("ens-5"))).ID
	f.upload(f.user("ens-5"), other, pfe.DocumentAuthorization)
	f.upload(f.st3, other, pfe.DocumentThesis)
	f.upload(f.st3, other, pfe.DocumentPlagiarism)

	state := func(in pfe.DefenseInput, name string) pfe.Check {
		for _, x := range must(f.s.CheckDefense(f.admin, in)).Checks {
			if x.Name == name {
				return x
			}
		}
		t.Fatalf("no check %q", name)
		return pfe.Check{}
	}
	blocked := func(t *testing.T, in pfe.DefenseInput, name, code, text string) {
		t.Helper()
		if x := state(in, name); x.State != pfe.CheckFailed || !strings.Contains(x.Text, text) {
			t.Errorf("%s: %+v", name, x)
		}
		_, err := f.s.ScheduleDefense(f.admin, in)
		refused(t, err, pfe.KindConflict, code)
	}
	t.Run("AC1 the room is taken", func(t *testing.T) {
		blocked(t, form(id), "room", "ROOM_CONFLICT", "Amphi A is taken")
	})
	t.Run("AC2 a jury member is busy, and named", func(t *testing.T) {
		in := form(other, func(in *pfe.DefenseInput) { in.Room = "Room B12" })
		blocked(t, in, "jury", "JURY_CONFLICT", "Sara Haddad, Mourad Ouali, Leila Brahimi are already at "+f.st1.Name)
		in.President, in.Members = "ens-1", nil // the supervisor of the other defense
		if x := state(in, "jury"); x.State != pfe.CheckFailed || !strings.Contains(x.Text, f.t1.Name+" is already at") {
			t.Errorf("got %+v", x)
		}
	})
	t.Run("AC3 the supervisor is busy", func(t *testing.T) {
		in := form(id, func(in *pfe.DefenseInput) { in.Room = "Room B12" })
		if x := state(in, "supervisor"); x.State != pfe.CheckFailed || !strings.Contains(x.Text, f.t1.Name) {
			t.Errorf("got %+v", x)
		}
		if x := state(in, "student"); x.State != pfe.CheckOK {
			t.Errorf("student: %+v", x)
		}
	})
	t.Run("AC4 no conflict", func(t *testing.T) {
		in := form(id)
		if free := must(f.s.CheckDefense(f.admin, in)).FreeSlots; slices.Contains(free, "10:00") || !slices.Contains(free, "11:00") {
			t.Errorf("free times %v", free)
		}
		in.Slot = "11:00"
		x := must(f.s.CheckDefense(f.admin, in))
		if !x.OK || len(x.Checks) != 7 {
			t.Errorf("got %+v", x)
		}
		must(f.s.ScheduleDefense(f.admin, in))
	})
	t.Run("an unfinished form waits, without a false alarm", func(t *testing.T) {
		x := must(f.s.CheckDefense(f.admin, pfe.DefenseInput{AssignmentID: other}))
		for _, k := range x.Checks[1:] {
			if k.State != pfe.CheckWaiting {
				t.Errorf("%s is %s", k.Name, k.State)
			}
		}
		if x.OK || x.Checks[0].State != pfe.CheckOK {
			t.Errorf("got %+v", x)
		}
	})
}

// AC3 for a student: one person can be a student and a teacher, so a student
// can be busy on a jury. People are compared by address, not by account.
func TestUS25_StudentBusyOnAJury(t *testing.T) {
	c := at("2027-06-01 09:00")
	users := append(demo.Users(), pfe.User{ID: "both", Email: "a.mansouri@estin.dz", Name: "Amina Mansouri", Role: pfe.RoleTeacher})
	s := must(pfe.New(users, c.option()))
	defer s.Close()
	u := func(id string) pfe.User { x, _ := s.User(id); return x }
	f := &fixture{t: t, s: s, admin: u("adm-1"), t1: u("ens-1"), t2: u("ens-2"), st1: u("etu-1"), st2: u("etu-2")}
	must(s.ScheduleDefense(f.admin, form(f.completed(f.st2), func(in *pfe.DefenseInput) { in.Members = []string{"ens-3", "both"} })))
	id := f.completed(f.st1)
	for _, k := range must(s.CheckDefense(f.admin, form(id, func(in *pfe.DefenseInput) { in.Room = "Room C04" }))).Checks {
		if k.Name == "student" && k.State != pfe.CheckFailed {
			t.Errorf("got %+v", k)
		}
	}
	_, err := s.ScheduleDefense(f.admin, form(id, func(in *pfe.DefenseInput) { in.Slot, in.Members = "11:00", []string{"ens-3", "both"} }))
	refused(t, err, pfe.KindInvalid, "INVALID_JURY") // nobody judges themselves
}

// ---------- US-28 ----------

func TestUS28_DefenseReport(t *testing.T) {
	c := at("2027-06-01 09:00")
	f := setup(t, c.option())
	id := must(f.s.ScheduleDefense(f.admin, form(f.completed(f.st1)))).ID
	president, member := f.t2, f.user("ens-3")
	t.Run("AC1 held only after the end, by the president", func(t *testing.T) {
		c.now = at("2027-06-12 10:59").now
		_, err := f.s.HoldDefense(president, id)
		refused(t, err, pfe.KindConflict, "NOT_FINISHED")
		_, err = f.s.UploadReport(president, id, "r.pdf", pdf)
		refused(t, err, pfe.KindConflict, "NOT_HELD")
		c.now = at("2027-06-12 11:00").now
		if d := must(f.s.Defenses(president))[0]; !d.CanHold || d.CanUploadReport {
			t.Errorf("got %+v", d)
		}
		_, err = f.s.HoldDefense(member, id)
		refused(t, err, pfe.KindForbidden, "")
		if d := must(f.s.HoldDefense(president, id)); d.Status != pfe.DefenseHeld || !d.CanUploadReport {
			t.Errorf("got %+v", d)
		}
		_, err = f.s.HoldDefense(president, id)
		refused(t, err, pfe.KindConflict, "INVALID_STATUS")
	})
	t.Run("AC3 nobody else uploads the report (BR16)", func(t *testing.T) {
		for _, u := range []pfe.User{member, f.t1, f.st1} {
			_, err := f.s.UploadReport(u, id, "r.pdf", pdf)
			refused(t, err, pfe.KindForbidden, "")
		}
	})
	t.Run("AC2 the president uploads it, AC4 everyone concerned reads it", func(t *testing.T) {
		_, err := f.s.UploadReport(president, id, "r.pdf", []byte("text"))
		refused(t, err, pfe.KindInvalid, "NOT_A_PDF")
		d := must(f.s.UploadReport(president, id, "r.pdf", pdf))
		r := d.Documents[len(d.Documents)-1]
		if d.Status != pfe.DefenseReportUploaded || r.Type != pfe.DocumentReport || r.UploadedBy != president.Name || !r.UploadedAt.Equal(c.now) {
			t.Errorf("got %+v", d)
		}
		if lastEvent(t, f) != "pfe.report.uploaded" {
			t.Errorf("event %s", lastEvent(t, f))
		}
		for _, u := range []pfe.User{f.st1, f.t1, f.admin} {
			if _, _, err := f.s.OpenDocument(u, r.ID); err != nil {
				t.Errorf("%s: %v", u.Name, err)
			}
		}
		if d := must(f.s.UploadReport(f.admin, id, "r2.pdf", pdf)); d.Documents[len(d.Documents)-1].Version != 2 {
			t.Error("the administrator can correct the report with a new version")
		}
	})
	t.Run("BR18 every step is in the history", func(t *testing.T) {
		var got []string
		for _, h := range must(f.s.History(f.admin)) {
			if h.Entity == "Document" || h.Entity == "Defense" {
				got = append(got, h.Action)
				if !strings.Contains(h.Label, f.st1.Name) {
					t.Errorf("%s: label %q", h.Action, h.Label)
				}
			}
		}
		slices.Reverse(got)
		want := "UPLOAD_AUTHORIZATION UPLOAD_THESIS UPLOAD_PLAGIARISM SCHEDULE HOLD UPLOAD_DEFENSE_REPORT CLOSE REPLACE_DEFENSE_REPORT"
		if strings.Join(got, " ") != want {
			t.Errorf("got %v", got)
		}
	})
	t.Run("unknown defense", func(t *testing.T) {
		_, err := f.s.HoldDefense(f.admin, 99)
		refused(t, err, pfe.KindNotFound, "")
	})
}
