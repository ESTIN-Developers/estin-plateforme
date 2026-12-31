// Package pfe holds the business rules of the PFE module.
//
// Service is the module's only entry point: every use case
// (US-01, US-03 → US-21, US-24, US-25, US-28, US-32) is one method, and every
// business rule (BR1 → BR18) is enforced inside it.
// Callers pass the acting user; the Service checks roles and ownership itself.
// It is safe for concurrent use. The data is kept in SQLite (store.go, schema.sql).
package pfe

import (
	"database/sql"
	"fmt"
	"slices"
	"strings"
	"time"
)

// Settings are the configurable limits of a campaign.
type Settings struct {
	AcademicYear    string
	MinSubjects     int      // BR1, decision D1
	MaxSubjects     int      // BR1, decision D1
	MaxApplications int      // BR7, decision D2
	Rooms           []string // of the defenses, until team A2 provides them
	Slots           []string // start times of the defenses, one hour each
}

// DefaultSettings follow the team decisions D1 and D2.
func DefaultSettings() Settings {
	return Settings{AcademicYear: "2026-2027", MinSubjects: 2, MaxSubjects: 3, MaxApplications: 3,
		Rooms: []string{"Amphi A", "Amphi B", "Room B12", "Room C04"},
		Slots: []string{"08:00", "09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00"}}
}

// Service runs the PFE campaign. Create it with New.
type Service struct {
	now      func() time.Time
	settings Settings
	users    []User // reference data of team A2, also copied into the database
	former   []User // known from past data only: their names are shown, they cannot sign in
	path     string
	db       *sql.DB
}

type subject struct {
	id int
	SubjectInput
	teacherID      string
	year           string
	status         SubjectStatus
	decisionReason string
	createdAt      time.Time
	submittedAt    *time.Time
}

type application struct {
	id         int
	subjectID  int
	studentID  string
	motivation string
	status     ApplicationStatus
	date       time.Time
}

// Option configures a Service.
type Option func(*Service)

// WithClock replaces the clock (tests use a fixed or stepping clock).
func WithClock(now func() time.Time) Option { return func(s *Service) { s.now = now } }

// WithSettings replaces the campaign limits.
func WithSettings(st Settings) Option { return func(s *Service) { s.settings = st } }

// WithDatabase keeps the data in this file. Without it, the data stays in
// memory and is lost when the program stops (used by the tests).
func WithDatabase(path string) Option { return func(s *Service) { s.path = path } }

// New opens the database and creates a Service over the given reference users.
func New(users []User, opts ...Option) (*Service, error) {
	s := &Service{now: time.Now, settings: DefaultSettings(), users: slices.Clone(users), path: ":memory:"}
	for _, o := range opts {
		o(s)
	}
	db, err := openDB(s.path)
	if err != nil {
		return nil, fmt.Errorf("open database %s: %w", s.path, err)
	}
	s.db = db
	if _, err := inTx(s, func(t *tx) (none, error) { t.saveUsers(s.users); s.former = t.formerUsers(s.users); return none{}, nil }); err != nil {
		db.Close()
		return nil, err
	}
	return s, nil
}

// Close closes the database.
func (s *Service) Close() error { return s.db.Close() }

// Empty reports whether no subject was ever created.
func (s *Service) Empty() (bool, error) {
	return inTx(s, func(t *tx) (bool, error) { return t.count("history") == 0, nil })
}

// ---------- US-01: sign-in ----------

// SignIn opens a demo account from its address alone. It refuses real people:
// anyone could type their address.
func (s *Service) SignIn(email string) (User, string, error) {
	u, landing, err := s.signIn(email, "")
	if err == nil && !u.Demo {
		return User{}, "", unauthorized("Use \"Sign in with Google\" for this address")
	}
	return u, landing, err
}

// SignInVerified opens the account of an address that Google has verified. A
// person with several accounts (see Accounts) chooses one by its role.
func (s *Service) SignInVerified(email string, role Role) (User, string, error) {
	return s.signIn(email, role)
}

// Accounts lists the accounts of an address: one for each role of the person.
func (s *Service) Accounts(email string) []User {
	return slices.DeleteFunc(slices.Clone(s.users), func(u User) bool { return u.Email != strings.ToLower(email) })
}

// signIn finds the user for an @estin.dz address and their landing screen. An
// empty role accepts the first account.
func (s *Service) signIn(email string, role Role) (User, string, error) {
	addr := strings.ToLower(strings.TrimSpace(email))
	if !strings.HasSuffix(addr, "@estin.dz") {
		return User{}, "", unauthorized("Only @estin.dz addresses can sign in")
	}
	for _, u := range s.users {
		if u.Email == addr && (role == "" || u.Role == role) {
			landing := map[Role]string{RoleTeacher: "my-subjects", RoleStudent: "catalog", RoleAdmin: "review"}[u.Role]
			return u, landing, nil
		}
	}
	if role != "" && len(s.Accounts(addr)) > 0 {
		return User{}, "", unauthorized("You do not have this role")
	}
	return User{}, "", unauthorized("This address is not in the school reference data")
}

// User returns a person by id.
func (s *Service) User(id string) (User, bool) {
	for _, people := range [][]User{s.users, s.former} {
		for _, u := range people {
			if u.ID == id {
				return u, true
			}
		}
	}
	return User{}, false
}

// ---------- US-03 / 04 / 05 / 07: teacher subjects ----------

// TeacherSubjects is the teacher's "My subjects" screen.
func (s *Service) TeacherSubjects(actor User) (TeacherDashboard, error) {
	return inTx(s, func(t *tx) (TeacherDashboard, error) {
		if err := need(actor, RoleTeacher); err != nil {
			return TeacherDashboard{}, err
		}
		d := TeacherDashboard{Subjects: []Subject{}, Max: t.svc.settings.MaxSubjects}
		proposed := 0
		for _, sb := range t.subjects("WHERE teacher_id = ? ORDER BY id", actor.ID) {
			d.Subjects = append(d.Subjects, t.view(sb))
			if sb.status != SubjectDraft && sb.status != SubjectRejected {
				proposed++
			}
		}
		d.CanCreate = t.countActive(actor.ID) < t.svc.settings.MaxSubjects
		if !d.CanCreate {
			d.Blocked = fmt.Sprintf("%d subjects maximum", t.svc.settings.MaxSubjects)
		}
		if proposed < t.svc.settings.MinSubjects {
			d.Reminder = fmt.Sprintf("Submit at least %d subjects this year (%d so far).", t.svc.settings.MinSubjects, proposed)
		}
		return d, nil
	})
}

// CreateSubject saves a new Draft subject (US-03, BR1).
func (s *Service) CreateSubject(actor User, in SubjectInput) (Subject, error) {
	return inTx(s, func(t *tx) (Subject, error) {
		if err := need(actor, RoleTeacher); err != nil {
			return Subject{}, err
		}
		if t.countActive(actor.ID) >= t.svc.settings.MaxSubjects {
			return Subject{}, conflict("MAX_SUBJECTS", fmt.Sprintf("%d subjects maximum", t.svc.settings.MaxSubjects))
		}
		clean, err := validateSubject(in)
		if err != nil {
			return Subject{}, err
		}
		sb := &subject{SubjectInput: clean, teacherID: actor.ID,
			year: t.svc.settings.AcademicYear, status: SubjectDraft, createdAt: t.svc.now()}
		t.insertSubject(sb)
		t.log("Subject", sb.id, "CREATE", actor, "", string(SubjectDraft), "")
		return t.view(sb), nil
	})
}

// TeacherSubject returns one of the teacher's own subjects.
func (s *Service) TeacherSubject(actor User, id int) (Subject, error) {
	return inTx(s, func(t *tx) (Subject, error) {
		sb, err := t.own(actor, id)
		if err != nil {
			return Subject{}, err
		}
		return t.view(sb), nil
	})
}

// UpdateSubject replaces the content of a Draft or Changes requested subject (US-04).
func (s *Service) UpdateSubject(actor User, id int, in SubjectInput) (Subject, error) {
	return inTx(s, func(t *tx) (Subject, error) {
		sb, err := t.own(actor, id)
		if err != nil {
			return Subject{}, err
		}
		if !editable(sb.status) {
			return Subject{}, conflict("READ_ONLY", "This subject has been submitted and can no longer be edited")
		}
		clean, err := validateSubject(in)
		if err != nil {
			return Subject{}, err
		}
		sb.SubjectInput = clean
		t.updateSubject(sb)
		t.log("Subject", sb.id, "UPDATE", actor, string(sb.status), string(sb.status), "")
		return t.view(sb), nil
	})
}

// DeleteSubject removes a Draft subject (US-04).
func (s *Service) DeleteSubject(actor User, id int) error {
	_, err := inTx(s, func(t *tx) (none, error) {
		sb, err := t.own(actor, id)
		if err != nil {
			return none{}, err
		}
		if sb.status != SubjectDraft {
			return none{}, conflict("NOT_DRAFT", "Only a draft subject can be deleted")
		}
		t.log("Subject", sb.id, "DELETE", actor, string(SubjectDraft), "", "")
		t.run("DELETE FROM subjects WHERE id = ?", sb.id)
		return none{}, nil
	})
	return err
}

// SubmitSubject sends a subject for review (US-05).
func (s *Service) SubmitSubject(actor User, id int) (Subject, error) {
	return inTx(s, func(t *tx) (Subject, error) {
		sb, err := t.own(actor, id)
		if err != nil {
			return Subject{}, err
		}
		if !editable(sb.status) {
			return Subject{}, conflict("INVALID_STATUS", "This subject has already been submitted")
		}
		if _, err := validateSubject(sb.SubjectInput); err != nil {
			return Subject{}, err
		}
		old := sb.status
		now := t.svc.now()
		sb.status, sb.submittedAt = SubjectSubmitted, &now
		t.updateSubject(sb)
		t.log("Subject", sb.id, "SUBMIT", actor, string(old), string(sb.status), "")
		t.emit("pfe.subject.submitted", map[string]any{"subjectId": sb.id, "teacherId": actor.ID})
		return t.view(sb), nil
	})
}

// ---------- US-06: administrator decision ----------

// ReviewFilter narrows the review list.
type ReviewFilter struct{ TeacherID, Domain string }

// SubjectsToReview lists Submitted and Under review subjects, oldest first.
func (s *Service) SubjectsToReview(actor User, f ReviewFilter) ([]Subject, error) {
	return inTx(s, func(t *tx) ([]Subject, error) {
		if err := need(actor, RoleAdmin); err != nil {
			return nil, err
		}
		list := t.subjects("WHERE status IN (?, ?) AND ? IN ('', teacher_id) ORDER BY submitted_at, id", SubjectSubmitted, SubjectUnderReview, f.TeacherID)
		list = slices.DeleteFunc(list, func(sb *subject) bool { return f.Domain != "" && !strings.EqualFold(sb.Domain, f.Domain) })
		return t.views(list), nil
	})
}

// ReviewSubject opens a subject; a Submitted one becomes Under review.
func (s *Service) ReviewSubject(actor User, id int) (Subject, error) {
	return inTx(s, func(t *tx) (Subject, error) {
		if err := need(actor, RoleAdmin); err != nil {
			return Subject{}, err
		}
		sb, err := t.subject(id)
		if err != nil {
			return Subject{}, err
		}
		if sb.status == SubjectSubmitted {
			sb.status = SubjectUnderReview
			t.updateSubject(sb)
			t.log("Subject", sb.id, "REVIEW", actor, string(SubjectSubmitted), string(sb.status), "")
		}
		return t.view(sb), nil
	})
}

// Decision is the administrator's verdict on a subject.
type Decision string

const (
	DecisionValidate Decision = "validate"
	DecisionReject   Decision = "reject"
	DecisionChanges  Decision = "changes"
)

// DecideSubject validates, rejects or sends back a subject Under review (BR4).
func (s *Service) DecideSubject(actor User, id int, d Decision, reason string) (Subject, error) {
	return inTx(s, func(t *tx) (Subject, error) {
		if err := need(actor, RoleAdmin); err != nil {
			return Subject{}, err
		}
		target, ok := map[Decision]SubjectStatus{
			DecisionValidate: SubjectValidated, DecisionReject: SubjectRejected, DecisionChanges: SubjectChangesRequested,
		}[d]
		if !ok {
			return Subject{}, invalid("VALIDATION", "Decision must be validate, reject or changes", nil)
		}
		sb, err := t.subject(id)
		if err != nil {
			return Subject{}, err
		}
		if sb.status != SubjectUnderReview {
			return Subject{}, conflict("INVALID_STATUS", "Open the subject for review before deciding")
		}
		reason = strings.TrimSpace(reason)
		if target != SubjectValidated && reason == "" {
			return Subject{}, invalid("REASON_REQUIRED", "A reason is required to reject or request changes",
				map[string]string{"reason": "Required"})
		}
		old := sb.status
		sb.status, sb.decisionReason = target, reason
		t.updateSubject(sb)
		t.log("Subject", sb.id, "DECIDE", actor, string(old), string(target), reason)
		t.emit("pfe.subject.decided", map[string]any{"subjectId": sb.id, "teacherId": sb.teacherID, "status": target, "reason": reason})
		return t.view(sb), nil
	})
}

// ---------- US-08: catalog ----------

// CatalogFilter narrows the catalog (US-08, US-09).
type CatalogFilter struct {
	Query, Domain, TeacherID string
	OpenOnly                 bool // only subjects with places left
}

// Catalog lists Validated and Closed (full) subjects (BR3).
func (s *Service) Catalog(actor User, f CatalogFilter) ([]Subject, error) {
	return inTx(s, func(t *tx) ([]Subject, error) {
		if err := need(actor, RoleStudent, RoleAdmin); err != nil {
			return nil, err
		}
		q := strings.ToLower(strings.TrimSpace(f.Query))
		var list []*subject
		// The text search stays in Go: LOWER and LIKE ignore accented capitals in SQLite.
		for _, sb := range t.subjects("ORDER BY id") {
			teacher, _ := t.svc.User(sb.teacherID)
			text := strings.ToLower(sb.Title + " " + sb.Description + " " + sb.Technologies + " " + sb.Domain + " " + teacher.Name)
			if published(sb.status) && (f.Domain == "" || strings.EqualFold(sb.Domain, f.Domain)) &&
				(f.TeacherID == "" || sb.teacherID == f.TeacherID) && (!f.OpenOnly || sb.status == SubjectValidated) &&
				(q == "" || strings.Contains(text, q)) {
				list = append(list, sb)
			}
		}
		return t.views(list), nil
	})
}

// CatalogSubject returns one published subject.
func (s *Service) CatalogSubject(actor User, id int) (Subject, error) {
	return inTx(s, func(t *tx) (Subject, error) {
		if err := need(actor, RoleStudent, RoleAdmin); err != nil {
			return Subject{}, err
		}
		sb, err := t.subject(id)
		if err != nil || !published(sb.status) {
			return Subject{}, notFound("Subject")
		}
		return t.view(sb), nil
	})
}

// ---------- US-10 / US-11: applications ----------

// Apply creates a Pending application (US-10, BR6, BR7).
func (s *Service) Apply(actor User, subjectID int, motivation string) (Application, error) {
	return inTx(s, func(t *tx) (Application, error) {
		if err := need(actor, RoleStudent); err != nil {
			return Application{}, err
		}
		sb, err := t.subject(subjectID)
		if err != nil || !published(sb.status) {
			return Application{}, notFound("Subject")
		}
		if sb.status == SubjectClosed {
			return Application{}, conflict("SUBJECT_FULL", "This subject is full")
		}
		motivation = strings.TrimSpace(motivation)
		if motivation == "" {
			return Application{}, invalid("VALIDATION", "A motivation message is required", map[string]string{"motivation": "Required"})
		}
		if t.assignmentOf(actor.ID) != nil {
			return Application{}, conflict("ALREADY_ASSIGNED", "You are already assigned to a subject")
		}
		active := 0
		for _, a := range t.applications("WHERE student_id = ?", actor.ID) {
			if a.subjectID == sb.id && a.status != ApplicationWithdrawn {
				return Application{}, conflict("DUPLICATE", "You already applied to this subject")
			}
			if a.status == ApplicationPending || a.status == ApplicationAccepted {
				active++
			}
		}
		if active >= t.svc.settings.MaxApplications {
			return Application{}, conflict("MAX_APPLICATIONS", fmt.Sprintf("%d applications maximum", t.svc.settings.MaxApplications))
		}
		a := &application{subjectID: sb.id, studentID: actor.ID,
			motivation: motivation, status: ApplicationPending, date: t.svc.now()}
		t.insertApplication(a)
		t.log("Application", a.id, "APPLY", actor, "", string(a.status), "")
		return t.appView(a), nil
	})
}

// MyApplications lists the student's applications (US-11).
func (s *Service) MyApplications(actor User) ([]Application, error) {
	return inTx(s, func(t *tx) ([]Application, error) {
		if err := need(actor, RoleStudent); err != nil {
			return nil, err
		}
		list := []Application{}
		for _, a := range t.applications("WHERE student_id = ? ORDER BY id", actor.ID) {
			list = append(list, t.appView(a))
		}
		return list, nil
	})
}

// Withdraw cancels a Pending application of the student (US-11).
func (s *Service) Withdraw(actor User, id int) (Application, error) {
	return inTx(s, func(t *tx) (Application, error) {
		if err := need(actor, RoleStudent); err != nil {
			return Application{}, err
		}
		a, err := t.application(id)
		if err != nil {
			return Application{}, err
		}
		if a.studentID != actor.ID {
			return Application{}, forbidden("This application is not yours")
		}
		if a.status != ApplicationPending {
			return Application{}, conflict("INVALID_STATUS", "Only a pending application can be withdrawn")
		}
		a.status = ApplicationWithdrawn
		t.updateApplication(a)
		t.log("Application", a.id, "WITHDRAW", actor, string(ApplicationPending), string(a.status), "")
		return t.appView(a), nil
	})
}

// ---------- US-12 / 13 / 14: teacher side ----------

// SubjectApplications lists the applications of one of the teacher's subjects (US-12).
func (s *Service) SubjectApplications(actor User, subjectID int, status ApplicationStatus) (Subject, []Application, error) {
	type result struct {
		subject Subject
		list    []Application
	}
	r, err := inTx(s, func(t *tx) (result, error) {
		sb, err := t.own(actor, subjectID)
		if err != nil {
			return result{}, err
		}
		list := []Application{}
		for _, a := range t.applications("WHERE subject_id = ? AND ? IN ('', status) ORDER BY id", sb.id, status) {
			list = append(list, t.appView(a))
		}
		return result{t.view(sb), list}, nil
	})
	return r.subject, r.list, err
}

// DecideApplication accepts or rejects a Pending application (US-13, BR8).
func (s *Service) DecideApplication(actor User, id int, accept bool) (Application, error) {
	return inTx(s, func(t *tx) (Application, error) {
		a, sb, err := t.ownApplication(actor, id)
		if err != nil {
			return Application{}, err
		}
		if a.status != ApplicationPending {
			return Application{}, conflict("INVALID_STATUS", "Only a pending application can be decided")
		}
		if accept {
			if t.remaining(sb) == 0 {
				return Application{}, conflict("SUBJECT_FULL", "No free place left on this subject")
			}
			a.status = ApplicationAccepted
		} else {
			a.status = ApplicationRejected
		}
		t.updateApplication(a)
		t.log("Application", a.id, "DECIDE", actor, string(ApplicationPending), string(a.status), "")
		t.emit("pfe.application.decided", map[string]any{"applicationId": a.id, "studentId": a.studentID, "status": a.status})
		return t.appView(a), nil
	})
}

// Assign makes an Accepted application an official assignment (US-14, BR8, BR9).
func (s *Service) Assign(actor User, applicationID int) (Assignment, error) {
	return inTx(s, func(t *tx) (Assignment, error) {
		a, sb, err := t.ownApplication(actor, applicationID)
		if err != nil {
			return Assignment{}, err
		}
		if a.status != ApplicationAccepted {
			return Assignment{}, conflict("INVALID_STATUS", "Accept the application before assigning")
		}
		if existing := t.assignmentOf(a.studentID); existing != nil {
			other, _ := t.subject(existing.SubjectID)
			return Assignment{}, conflict("ALREADY_ASSIGNED", fmt.Sprintf("This student is already assigned to %q", other.Title))
		}
		if t.remaining(sb) == 0 {
			return Assignment{}, conflict("SUBJECT_FULL", "No free place left on this subject")
		}
		as := &Assignment{SubjectID: sb.id, StudentID: a.studentID, TeacherID: actor.ID, AssignedAt: t.svc.now()}
		t.insertAssignment(as)
		t.log("Assignment", as.ID, "ASSIGN", actor, "", "ASSIGNED", "")

		// BR9, decision D3: the student's other pending applications are withdrawn.
		for _, other := range t.applications("WHERE student_id = ? AND id <> ? AND status = ? ORDER BY id", a.studentID, a.id, ApplicationPending) {
			other.status = ApplicationWithdrawn
			t.updateApplication(other)
			t.log("Application", other.id, "AUTO_WITHDRAW", actor, string(ApplicationPending), string(other.status), "Student assigned to another subject")
		}
		// BR8: the subject closes when full.
		if t.remaining(sb) == 0 {
			sb.status = SubjectClosed
			t.updateSubject(sb)
			t.log("Subject", sb.id, "CLOSE", actor, string(SubjectValidated), string(SubjectClosed), "Capacity reached")
		}
		t.emit("pfe.assignment.created", map[string]any{"assignmentId": as.ID, "studentId": as.StudentID, "subjectId": sb.id, "teacherId": actor.ID})
		return *as, nil
	})
}

// ---------- US-15: my assignment ----------

// AssignmentOf returns a student's assignment. Students see only their own;
// teachers only their own students'; administrators everyone's.
func (s *Service) AssignmentOf(actor User, studentID string) (MyPFE, error) {
	return inTx(s, func(t *tx) (MyPFE, error) {
		if studentID == "" {
			studentID = actor.ID
		}
		if actor.Role == RoleStudent && studentID != actor.ID {
			return MyPFE{}, forbidden("You can only see your own assignment")
		}
		as := t.assignmentOf(studentID)
		if as == nil {
			return MyPFE{Message: "You have no assigned subject yet. Browse the catalog to apply."}, nil
		}
		if actor.Role == RoleTeacher && as.TeacherID != actor.ID {
			return MyPFE{}, forbidden("This student is not supervised by you")
		}
		sb, _ := t.subject(as.SubjectID)
		v := t.view(sb)
		f := t.file(as, actor)
		return MyPFE{Assigned: true, Subject: &v, Supervisor: &v.Supervisor, AssignedAt: as.AssignedAt, File: &f}, nil
	})
}

// ---------- BR18: history and events ----------

// History lists every change, newest first (BR18).
func (s *Service) History(actor User) ([]HistoryEntry, error) {
	return inTx(s, func(t *tx) ([]HistoryEntry, error) {
		if err := need(actor, RoleAdmin); err != nil {
			return nil, err
		}
		return t.history(), nil
	})
}

// Events lists emitted domain events, newest first.
func (s *Service) Events(actor User) ([]Event, error) {
	return inTx(s, func(t *tx) ([]Event, error) {
		if err := need(actor, RoleAdmin); err != nil {
			return nil, err
		}
		return t.events(), nil
	})
}

// ---------- internals ----------

// none is the result of a use case that returns nothing.
type none struct{}

func need(actor User, roles ...Role) error {
	if actor.ID == "" {
		return unauthorized("Sign-in required")
	}
	if !slices.Contains(roles, actor.Role) {
		return forbidden("This action is not available for your role")
	}
	return nil
}

func editable(st SubjectStatus) bool  { return st == SubjectDraft || st == SubjectChangesRequested }
func published(st SubjectStatus) bool { return st == SubjectValidated || st == SubjectClosed }

func validateSubject(in SubjectInput) (SubjectInput, error) {
	trim := func(p *string) { *p = strings.TrimSpace(*p) }
	for _, p := range []*string{&in.Title, &in.Description, &in.ProblemStatement, &in.Objectives,
		&in.Technologies, &in.Skills, &in.Constraints, &in.Domain} {
		trim(p)
	}
	details := map[string]string{}
	for field, v := range map[string]string{"title": in.Title, "description": in.Description,
		"problemStatement": in.ProblemStatement, "objectives": in.Objectives} {
		if v == "" {
			details[field] = "Required"
		}
	}
	if in.Capacity == 0 {
		in.Capacity = 1
	}
	if in.Capacity != 1 && in.Capacity != 2 {
		details["capacity"] = "Capacity must be 1 or 2"
	}
	if len(details) > 0 {
		return in, invalid("VALIDATION", "Some fields are missing or invalid", details)
	}
	return in, nil
}

func (t *tx) countActive(teacherID string) int {
	return t.count("subjects WHERE teacher_id = ? AND year = ? AND status <> ?", teacherID, t.svc.settings.AcademicYear, SubjectRejected)
}

func (t *tx) subject(id int) (*subject, error) {
	if sb := first(t.subjects("WHERE id = ?", id)); sb != nil {
		return sb, nil
	}
	return nil, notFound("Subject")
}

func (t *tx) own(actor User, id int) (*subject, error) {
	if err := need(actor, RoleTeacher); err != nil {
		return nil, err
	}
	sb, err := t.subject(id)
	if err != nil {
		return nil, err
	}
	if sb.teacherID != actor.ID {
		return nil, forbidden("This subject belongs to another teacher")
	}
	return sb, nil
}

func (t *tx) application(id int) (*application, error) {
	if a := first(t.applications("WHERE id = ?", id)); a != nil {
		return a, nil
	}
	return nil, notFound("Application")
}

func (t *tx) ownApplication(actor User, id int) (*application, *subject, error) {
	if err := need(actor, RoleTeacher); err != nil {
		return nil, nil, err
	}
	a, err := t.application(id)
	if err != nil {
		return nil, nil, err
	}
	sb, _ := t.subject(a.subjectID)
	if sb.teacherID != actor.ID {
		return nil, nil, forbidden("This application is for another teacher's subject")
	}
	return a, sb, nil
}

func (t *tx) assignmentOf(studentID string) *Assignment {
	return first(t.assignments("WHERE student_id = ?", studentID))
}

func (t *tx) remaining(sb *subject) int {
	return max(0, sb.Capacity-t.count("assignments WHERE subject_id = ?", sb.id))
}

func (t *tx) view(sb *subject) Subject {
	teacher, _ := t.svc.User(sb.teacherID)
	return Subject{
		ID: sb.id, SubjectInput: sb.SubjectInput, TeacherID: sb.teacherID, Year: sb.year, Status: sb.status,
		DecisionReason: sb.decisionReason, CreatedAt: sb.createdAt, SubmittedAt: sb.submittedAt,
		Supervisor:        Person{ID: teacher.ID, Name: teacher.Name, Email: teacher.Email},
		ApplicationsCount: t.count("applications WHERE subject_id = ?", sb.id), RemainingPlaces: t.remaining(sb), Editable: editable(sb.status),
		Full: sb.status == SubjectClosed, CanApply: sb.status == SubjectValidated,
	}
}

func (t *tx) views(list []*subject) []Subject {
	out := make([]Subject, 0, len(list))
	for _, sb := range list {
		out = append(out, t.view(sb))
	}
	return out
}

func (t *tx) appView(a *application) Application {
	st, _ := t.svc.User(a.studentID)
	sb, _ := t.subject(a.subjectID)
	as := t.assignmentOf(a.studentID)
	return Application{
		ID: a.id, SubjectID: a.subjectID, SubjectTitle: sb.Title, Student: st, Motivation: a.motivation,
		Status: a.status, Date: a.date, Assigned: as != nil && as.SubjectID == a.subjectID,
		CanWithdraw: a.status == ApplicationPending,
	}
}

func (t *tx) log(entity string, id int, action string, author User, oldSt, newSt, reason string) {
	t.insertHistory(HistoryEntry{Entity: entity, EntityID: id, Action: action,
		Label: t.label(entity, id), Author: author.Name, OldStatus: oldSt, NewStatus: newSt, Reason: reason, Date: t.svc.now()})
}

// label names the subject (and student) a history entry is about. It is kept
// in the entry, so it stays readable after a draft is deleted.
func (t *tx) label(entity string, id int) string {
	subjectID, studentID := id, ""
	switch entity {
	case "Application":
		if a, err := t.application(id); err == nil {
			subjectID, studentID = a.subjectID, a.studentID
		}
	case "Assignment":
		if as := first(t.assignments("WHERE id = ?", id)); as != nil {
			subjectID, studentID = as.SubjectID, as.StudentID
		}
	case "Document", "Defense":
		table := map[string]string{"Document": "documents", "Defense": "defenses"}[entity]
		if as := first(t.assignments("WHERE id = (SELECT assignment_id FROM "+table+" WHERE id = ?)", id)); as != nil {
			subjectID, studentID = as.SubjectID, as.StudentID
		}
	}
	sb, err := t.subject(subjectID)
	if err != nil {
		return ""
	}
	if student, ok := t.svc.User(studentID); ok {
		return student.Name + " · " + sb.Title
	}
	return sb.Title
}

func (t *tx) emit(typ string, payload map[string]any) {
	t.insertEvent(Event{Type: typ, Payload: payload, Date: t.svc.now()})
}
