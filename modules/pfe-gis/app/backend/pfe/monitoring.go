package pfe

import (
	"cmp"
	"slices"
	"strings"
	"time"
)

// Project is a subject with its assigned students (US-16).
type Project struct {
	Subject
	Students     []User `json:"students"`
	Inconsistent bool   `json:"inconsistent"` // more students than places
}

// WaitingStudent is a student without a subject (US-17).
type WaitingStudent struct {
	User
	ActiveApplications int `json:"activeApplications"` // pending or accepted
}

// Overview is the administrator's view of the campaign (US-16, US-17).
type Overview struct {
	Projects                   []Project        `json:"projects"`
	StudentsCount              int              `json:"studentsCount"`
	AssignedCount              int              `json:"assignedCount"`
	StudentsWithoutSubject     []WaitingStudent `json:"studentsWithoutSubject"`
	SubjectsWithoutApplication []Subject        `json:"subjectsWithoutApplication"`
}

// ReportStatus says where a student stands in the report (US-18).
type ReportStatus string

const (
	ReportAssigned   ReportStatus = "ASSIGNED"
	ReportPending    ReportStatus = "PENDING"    // applied, no assignment yet
	ReportUnassigned ReportStatus = "UNASSIGNED" // no active application
)

// ReportRow is one student of the assignment report (US-18). The subject,
// supervisor and date are filled only when the student is assigned.
type ReportRow struct {
	Student    User         `json:"student"`
	Status     ReportStatus `json:"status"`
	Subject    string       `json:"subject,omitempty"`
	Supervisor *Person      `json:"supervisor,omitempty"`
	AssignedAt *time.Time   `json:"assignedAt,omitempty"`
}

// ReportFilter narrows the report; empty fields do not filter.
type ReportFilter struct {
	Program   string
	Specialty string
	Group     string
	TeacherID string
}

// Report is the filtered report, with the choices each filter offers.
type Report struct {
	Rows        []ReportRow `json:"rows"`
	Programs    []string    `json:"programs"`
	Specialties []string    `json:"specialties"`
	Groups      []string    `json:"groups"`
	Teachers    []Person    `json:"teachers"`
}

// Overview lists every subject with its students, and who still needs
// attention. The query searches the projects by student name or ID, subject
// or supervisor (US-16, US-17).
func (s *Service) Overview(actor User, query string) (Overview, error) {
	return inTx(s, func(t *tx) (Overview, error) {
		if err := need(actor, RoleAdmin); err != nil {
			return Overview{}, err
		}
		out := Overview{Projects: []Project{}, StudentsWithoutSubject: []WaitingStudent{}, SubjectsWithoutApplication: []Subject{}}

		q := strings.ToLower(strings.TrimSpace(query))
		for _, sb := range t.subjects("ORDER BY id") {
			p := Project{Subject: t.view(sb), Students: t.studentsOf(sb.id)}
			p.Inconsistent = len(p.Students) > sb.Capacity
			if p.matches(q) {
				out.Projects = append(out.Projects, p)
			}
			if sb.status == SubjectValidated && t.activeApplications("subject_id", sb.id) == 0 {
				out.SubjectsWithoutApplication = append(out.SubjectsWithoutApplication, p.Subject)
			}
		}
		slices.SortStableFunc(out.Projects, func(a, b Project) int {
			return cmp.Or(cmp.Compare(a.Supervisor.Name, b.Supervisor.Name), cmp.Compare(a.Title, b.Title))
		})

		for _, st := range t.students() {
			out.StudentsCount++
			if t.assignmentOf(st.ID) != nil {
				out.AssignedCount++
				continue
			}
			n := t.activeApplications("student_id", st.ID)
			out.StudentsWithoutSubject = append(out.StudentsWithoutSubject, WaitingStudent{User: st, ActiveApplications: n})
		}
		return out, nil
	})
}

// Report lists every student with their assignment, by name (US-18).
func (s *Service) Report(actor User, f ReportFilter) (Report, error) {
	return inTx(s, func(t *tx) (Report, error) {
		if err := need(actor, RoleAdmin); err != nil {
			return Report{}, err
		}
		out := Report{Rows: []ReportRow{}, Programs: []string{}, Specialties: []string{}, Groups: []string{}, Teachers: []Person{}}
		for _, st := range t.students() {
			out.Programs = append(out.Programs, st.Program)
			out.Specialties = append(out.Specialties, st.Specialty)
			out.Groups = append(out.Groups, st.Group)

			row := t.reportRow(st)
			supervisorID := ""
			if row.Supervisor != nil {
				supervisorID = row.Supervisor.ID
			}
			if accepts(f.Program, st.Program) && accepts(f.Specialty, st.Specialty) && accepts(f.Group, st.Group) && accepts(f.TeacherID, supervisorID) {
				out.Rows = append(out.Rows, row)
			}
		}
		for _, list := range []*[]string{&out.Programs, &out.Specialties, &out.Groups} {
			slices.Sort(*list)
			*list = slices.Compact(*list)
		}
		for _, u := range t.svc.users {
			if u.Role == RoleTeacher {
				out.Teachers = append(out.Teachers, Person{ID: u.ID, Name: u.Name, Email: u.Email})
			}
		}
		slices.SortFunc(out.Teachers, func(a, b Person) int { return cmp.Compare(a.Name, b.Name) })
		return out, nil
	})
}

// ---------- internals ----------

func accepts(filter, value string) bool { return filter == "" || filter == value }

func (p Project) matches(q string) bool {
	texts := []string{p.Title, p.Supervisor.Name}
	for _, st := range p.Students {
		texts = append(texts, st.Name, st.StudentID)
	}
	return slices.ContainsFunc(texts, func(t string) bool { return strings.Contains(strings.ToLower(t), q) })
}

// students returns the reference students, by name.
func (t *tx) students() []User {
	var out []User
	for _, u := range t.svc.users {
		if u.Role == RoleStudent {
			out = append(out, u)
		}
	}
	slices.SortFunc(out, func(a, b User) int { return cmp.Compare(a.Name, b.Name) })
	return out
}

func (t *tx) studentsOf(subjectID int) []User {
	out := []User{}
	for _, as := range t.assignments("WHERE subject_id = ? ORDER BY id", subjectID) {
		st, _ := t.svc.User(as.StudentID)
		out = append(out, st)
	}
	return out
}

// activeApplications counts the pending and accepted applications of a subject
// or a student; column is "subject_id" or "student_id".
func (t *tx) activeApplications(column string, id any) int {
	return t.count("applications WHERE "+column+" = ? AND status IN (?, ?)", id, ApplicationPending, ApplicationAccepted)
}

func (t *tx) reportRow(st User) ReportRow {
	if as := t.assignmentOf(st.ID); as != nil {
		sb, _ := t.subject(as.SubjectID)
		supervisor := t.view(sb).Supervisor
		return ReportRow{Student: st, Status: ReportAssigned, Subject: sb.Title, Supervisor: &supervisor, AssignedAt: &as.AssignedAt}
	}
	if t.activeApplications("student_id", st.ID) > 0 {
		return ReportRow{Student: st, Status: ReportPending}
	}
	return ReportRow{Student: st, Status: ReportUnassigned}
}
