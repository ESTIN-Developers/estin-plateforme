package pfe

import (
	"fmt"
	"slices"
	"strings"
	"time"
)

// DefenseStatus follows BR17. The last state, archived, is for US-29.
type DefenseStatus string

const (
	DefenseScheduled      DefenseStatus = "SCHEDULED"
	DefenseHeld           DefenseStatus = "HELD"
	DefenseReportUploaded DefenseStatus = "REPORT_UPLOADED"
)

const (
	slotLength = time.Hour
	jurySize   = 3 // BR14, president included
)

// campus is the time zone of the defenses. Algeria has no summer time.
var campus = time.FixedZone("Algiers", 60*60)

// DefenseInput is what the administrator fills in (US-24).
type DefenseInput struct {
	AssignmentID int      `json:"assignmentId"`
	Date         string   `json:"date"` // 2027-06-12
	Slot         string   `json:"slot"` // 10:00
	Room         string   `json:"room"`
	President    string   `json:"president"` // teacher id
	Members      []string `json:"members"`   // teacher ids
	Notes        string   `json:"notes"`
}

// JuryMember is a teacher on a jury.
type JuryMember struct {
	Person
	President bool `json:"president"`
}

// Defense is a defense as seen by the person who asks.
type Defense struct {
	ID              int           `json:"id"`
	Date            string        `json:"date"`
	Slot            string        `json:"slot"`
	End             string        `json:"end"`
	Room            string        `json:"room"`
	Status          DefenseStatus `json:"status"`
	Notes           string        `json:"notes,omitempty"` // not shown to the student
	Student         User          `json:"student"`
	Subject         string        `json:"subject"`
	Supervisor      Person        `json:"supervisor"`
	Jury            []JuryMember  `json:"jury"` // the president first
	Documents       []Document    `json:"documents"`
	CanHold         bool          `json:"canHold"`
	CanUploadReport bool          `json:"canUploadReport"`
}

type defense struct {
	id, assignmentID int
	date, slot, room string
	status           DefenseStatus
	notes            string
}

// DefenseForm is what the scheduling screen needs before the choice (US-24 AC2).
type DefenseForm struct {
	File     File     `json:"file"`
	Rooms    []string `json:"rooms"`
	Slots    []string `json:"slots"`
	Teachers []Person `json:"teachers"` // those who can sit on this jury
}

// CheckState is the answer to one check.
type CheckState string

const (
	CheckOK      CheckState = "ok"
	CheckFailed  CheckState = "failed"
	CheckWaiting CheckState = "waiting" // something is not chosen yet
)

// Check is one condition of a defense, with a sentence for the screen.
type Check struct {
	Name  string     `json:"name"`
	State CheckState `json:"state"`
	Text  string     `json:"text"`
	kind  Kind
	code  string
}

// DefenseCheck is the result of every check, and the times of that day that
// suit the chosen room and jury (US-25).
type DefenseCheck struct {
	OK        bool     `json:"ok"`
	Checks    []Check  `json:"checks"`
	FreeSlots []string `json:"freeSlots"`
}

// ---------- US-24, US-25: schedule without conflict ----------

// DefenseForm returns the file to schedule and the possible choices.
func (s *Service) DefenseForm(actor User, assignmentID int) (DefenseForm, error) {
	return inTx(s, func(t *tx) (DefenseForm, error) {
		as, err := t.toSchedule(actor, assignmentID)
		if err != nil {
			return DefenseForm{}, err
		}
		out := DefenseForm{File: t.file(as, actor), Rooms: s.settings.Rooms, Slots: s.settings.Slots, Teachers: []Person{}}
		for _, u := range s.users {
			if u.Role == RoleTeacher && u.Email != out.File.Supervisor.Email && u.Email != out.File.Student.Email {
				out.Teachers = append(out.Teachers, Person{ID: u.ID, Name: u.Name, Email: u.Email})
			}
		}
		slices.SortFunc(out.Teachers, func(a, b Person) int { return strings.Compare(a.Name, b.Name) })
		return out, nil
	})
}

// CheckDefense runs every check on a form, even an unfinished one, and saves nothing.
func (s *Service) CheckDefense(actor User, in DefenseInput) (DefenseCheck, error) {
	return inTx(s, func(t *tx) (DefenseCheck, error) {
		as, err := t.toSchedule(actor, in.AssignmentID)
		if err != nil {
			return DefenseCheck{}, err
		}
		out := DefenseCheck{Checks: t.checkDefense(as, in), FreeSlots: []string{}}
		out.OK = !slices.ContainsFunc(out.Checks, func(c Check) bool { return c.State != CheckOK })
		for _, slot := range s.settings.Slots {
			if start, err := slotStart(in.Date, slot); err == nil && start.After(s.now()) && len(t.conflicts(as, in, slot)) == 0 {
				out.FreeSlots = append(out.FreeSlots, slot)
			}
		}
		return out, nil
	})
}

// ScheduleDefense saves a defense when every check passes (BR13, BR14, BR15).
func (s *Service) ScheduleDefense(actor User, in DefenseInput) (Defense, error) {
	return inTx(s, func(t *tx) (Defense, error) {
		as, err := t.toSchedule(actor, in.AssignmentID)
		if err != nil {
			return Defense{}, err
		}
		for _, c := range t.checkDefense(as, in) {
			if c.State != CheckOK {
				return Defense{}, &Error{Kind: c.kind, Code: c.code, Message: c.Text}
			}
		}
		d := &defense{assignmentID: as.ID, date: in.Date, slot: in.Slot, room: in.Room, status: DefenseScheduled, notes: strings.TrimSpace(in.Notes)}
		t.insertDefense(d, in.President, in.Members)
		t.log("Defense", d.id, "SCHEDULE", actor, "", string(d.status), "")
		t.emit("pfe.defense.scheduled", map[string]any{"defenseId": d.id, "studentId": as.StudentID, "supervisorId": as.TeacherID,
			"jury": append([]string{in.President}, in.Members...), "date": d.date, "slot": d.slot, "room": d.room})
		return t.defenseView(d, actor), nil
	})
}

// Defenses lists the defenses by date: all of them for the administrator, and
// for a teacher those where they are on the jury or supervise the student.
func (s *Service) Defenses(actor User) ([]Defense, error) {
	return inTx(s, func(t *tx) ([]Defense, error) {
		if err := need(actor, RoleAdmin, RoleTeacher); err != nil {
			return nil, err
		}
		out := []Defense{}
		for _, d := range t.defenses("ORDER BY date, slot, room") {
			v := t.defenseView(d, actor)
			if actor.Role == RoleAdmin || v.Supervisor.ID == actor.ID || v.onJury(actor) {
				out = append(out, v)
			}
		}
		return out, nil
	})
}

// ---------- US-28: defense report ----------

// HoldDefense marks a past defense as held (US-28 AC1, BR17).
func (s *Service) HoldDefense(actor User, id int) (Defense, error) {
	return inTx(s, func(t *tx) (Defense, error) {
		d, err := t.ownDefense(actor, id)
		if err != nil {
			return Defense{}, err
		}
		if d.status != DefenseScheduled {
			return Defense{}, conflict("INVALID_STATUS", "This defense is already marked as held")
		}
		if !t.finished(d) {
			return Defense{}, conflict("NOT_FINISHED", "The defense has not taken place yet")
		}
		t.setDefenseStatus(d, DefenseHeld)
		t.log("Defense", d.id, "HOLD", actor, string(DefenseScheduled), string(d.status), "")
		return t.defenseView(d, actor), nil
	})
}

// UploadReport adds the defense report, which closes the defense (BR16, BR17).
// The report can be replaced by a new version, for example to fix a mistake.
func (s *Service) UploadReport(actor User, id int, name string, content []byte) (Defense, error) {
	return inTx(s, func(t *tx) (Defense, error) {
		d, err := t.ownDefense(actor, id)
		if err != nil {
			return Defense{}, err
		}
		if d.status == DefenseScheduled {
			return Defense{}, conflict("NOT_HELD", "Mark the defense as held first")
		}
		as := first(t.assignments("WHERE id = ?", d.assignmentID))
		if err := t.saveDocument(actor, as, DocumentReport, name, content); err != nil {
			return Defense{}, err
		}
		if d.status == DefenseHeld {
			t.setDefenseStatus(d, DefenseReportUploaded)
			t.log("Defense", d.id, "CLOSE", actor, string(DefenseHeld), string(d.status), "")
			t.emit("pfe.report.uploaded", map[string]any{"defenseId": d.id, "studentId": as.StudentID})
		}
		return t.defenseView(d, actor), nil
	})
}

// ---------- internals ----------

// toSchedule finds an assignment that has no defense yet.
func (t *tx) toSchedule(actor User, assignmentID int) (*Assignment, error) {
	if err := need(actor, RoleAdmin); err != nil {
		return nil, err
	}
	as := first(t.assignments("WHERE id = ?", assignmentID))
	if as == nil {
		return nil, notFound("PFE file")
	}
	if t.count("defenses WHERE assignment_id = ?", as.ID) > 0 {
		return nil, conflict("ALREADY_SCHEDULED", "The defense of this student is already scheduled")
	}
	return as, nil
}

// ownDefense finds a defense for its president or an administrator (BR16).
func (t *tx) ownDefense(actor User, id int) (*defense, error) {
	if err := need(actor, RoleAdmin, RoleTeacher); err != nil {
		return nil, err
	}
	d := first(t.defenses("WHERE id = ?", id))
	if d == nil {
		return nil, notFound("Defense")
	}
	if !t.leads(actor, d) {
		return nil, forbidden("Only the jury president or the administrator can do this")
	}
	return d, nil
}

func (t *tx) leads(actor User, d *defense) bool {
	return actor.Role == RoleAdmin || t.count("jury_members WHERE defense_id = ? AND teacher_id = ? AND president", d.id, actor.ID) > 0
}

func slotStart(date, slot string) (time.Time, error) {
	return time.ParseInLocation("2006-01-02 15:04", date+" "+slot, campus)
}

func (t *tx) finished(d *defense) bool {
	start, err := slotStart(d.date, d.slot)
	return err == nil && !t.svc.now().Before(start.Add(slotLength))
}

// checkDefense answers every check, in the order of the screen.
func (t *tx) checkDefense(as *Assignment, in DefenseInput) []Check {
	f := t.file(as, User{})
	documents := Check{Name: "documents", State: CheckOK, Text: "The 3 documents are present", kind: KindConflict, code: "FILE_INCOMPLETE"}
	if !f.Complete {
		documents.State, documents.Text = CheckFailed, "Missing documents: "+f.missingText()
	}

	when := Check{Name: "date", State: CheckOK, Text: "The date and time are valid", kind: KindInvalid, code: "INVALID_DATE"}
	start, err := slotStart(in.Date, in.Slot)
	switch {
	case in.Date == "" || in.Slot == "":
		when.State, when.Text = CheckWaiting, "Choose a date and a time"
	case err != nil || !slices.Contains(t.svc.settings.Slots, in.Slot):
		when.State, when.Text = CheckFailed, "This date or time is not valid"
	case !start.After(t.svc.now()):
		when.State, when.Text = CheckFailed, "This date is in the past"
	}

	jury := t.checkJury(f, in)

	// The conflicts have a meaning only for a real slot.
	found := map[string]string{}
	if when.State == CheckOK {
		found = t.conflicts(as, in, in.Slot)
	}
	free := func(name, waiting, ok string, chosen bool) Check {
		c := Check{Name: name, State: CheckOK, Text: ok, kind: KindConflict, code: strings.ToUpper(name) + "_CONFLICT"}
		if !chosen || when.State != CheckOK {
			c.State, c.Text = CheckWaiting, waiting
		} else if text, busy := found[name]; busy {
			c.State, c.Text = CheckFailed, text
		}
		return c
	}
	room := free("room", "Choose a room, a date and a time", in.Room+" is free", in.Room != "")
	if in.Room != "" && !slices.Contains(t.svc.settings.Rooms, in.Room) {
		room = Check{Name: "room", State: CheckFailed, Text: "This room does not exist", kind: KindInvalid, code: "INVALID_ROOM"}
	}
	return []Check{documents, when, room, jury,
		free("jury", "The jury’s time is checked once it is chosen", "The jury is free", in.President != "" || len(in.chosenMembers()) > 0),
		free("student", "The student’s time is checked with the date", f.Student.Name+" is free", true),
		free("supervisor", "The supervisor’s time is checked with the date", f.Supervisor.Name+" is free", true),
	}
}

// checkJury applies BR14: 3 different teachers, one of them president, and not
// the supervisor. People are compared by address, because one person can have
// two accounts.
func (t *tx) checkJury(f File, in DefenseInput) Check {
	c := Check{Name: "composition", State: CheckOK, Text: "3 different teachers, with a president", kind: KindInvalid, code: "INVALID_JURY"}
	fail := func(text string) Check { c.State, c.Text = CheckFailed, text; return c }
	seen := map[string]bool{}
	for _, id := range append([]string{in.President}, in.chosenMembers()...) {
		if id == "" {
			continue
		}
		u, ok := t.svc.User(id)
		switch {
		case !ok || u.Role != RoleTeacher:
			return fail("The jury must be made of teachers")
		case u.Email == f.Supervisor.Email:
			return fail(u.Name + " supervises this student and cannot be on the jury")
		case u.Email == f.Student.Email:
			return fail(u.Name + " is the student of this defense")
		case seen[u.Email]:
			return fail(u.Name + " is chosen twice")
		}
		seen[u.Email] = true
	}
	if len(seen) > jurySize {
		return fail("The jury has 3 teachers at most")
	}
	if in.President == "" || len(seen) < jurySize {
		c.State, c.Text = CheckWaiting, "Choose a president and 2 members"
	}
	return c
}

func (in DefenseInput) chosenMembers() []string {
	return slices.DeleteFunc(slices.Clone(in.Members), func(id string) bool { return id == "" })
}

// conflicts compares the form with the other defenses of that date and slot
// (BR15). The keys are "room", "jury", "student" and "supervisor".
func (t *tx) conflicts(as *Assignment, in DefenseInput, slot string) map[string]string {
	found := map[string][]string{}
	for _, d := range t.defenses("WHERE date = ? AND slot = ? ORDER BY id", in.Date, slot) {
		other := t.defenseView(d, User{})
		where := fmt.Sprintf("%s’s defense at %s, %s", other.Student.Name, d.slot, d.room)
		if d.room == in.Room {
			found["room"] = append(found["room"], fmt.Sprintf("%s is taken: %s", d.room, where))
		}
		busy := map[string]bool{other.Student.Email: true, other.Supervisor.Email: true}
		for _, j := range other.Jury {
			busy[j.Email] = true
		}
		check := func(key string, ids ...string) {
			var names []string
			for _, id := range ids {
				if u, ok := t.svc.User(id); ok && busy[u.Email] {
					names = append(names, u.Name)
				}
			}
			if len(names) == 1 {
				found[key] = append(found[key], fmt.Sprintf("%s is already at %s", names[0], where))
			} else if len(names) > 1 {
				found[key] = append(found[key], fmt.Sprintf("%s are already at %s", strings.Join(names, ", "), where))
			}
		}
		check("jury", append([]string{in.President}, in.chosenMembers()...)...)
		check("student", as.StudentID)
		check("supervisor", as.TeacherID)
	}
	out := map[string]string{}
	for key, texts := range found {
		out[key] = strings.Join(texts, ". ")
	}
	return out
}

func (d Defense) onJury(u User) bool {
	return slices.ContainsFunc(d.Jury, func(j JuryMember) bool { return j.ID == u.ID })
}

func (t *tx) defenseView(d *defense, actor User) Defense {
	as := first(t.assignments("WHERE id = ?", d.assignmentID))
	student, _ := t.svc.User(as.StudentID)
	sb, _ := t.subject(as.SubjectID)
	start, _ := slotStart(d.date, d.slot)
	v := Defense{ID: d.id, Date: d.date, Slot: d.slot, End: start.Add(slotLength).Format("15:04"), Room: d.room, Status: d.status,
		Student: student, Subject: sb.Title, Supervisor: t.person(as.TeacherID), Jury: t.jury(d.id), Documents: t.latestDocuments(as.ID)}
	if actor.Role != RoleStudent {
		v.Notes = d.notes
	}
	if actor.ID != "" && t.leads(actor, d) {
		v.CanHold = d.status == DefenseScheduled && t.finished(d)
		v.CanUploadReport = d.status != DefenseScheduled
	}
	return v
}
