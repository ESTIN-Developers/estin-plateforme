package pfe

import (
	"database/sql"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	_ "modernc.org/sqlite" // the SQLite driver, written in Go: nothing to install
)

//go:embed schema.sql
var schema string

// openDB opens the database file and creates the missing tables.
func openDB(path string) (*sql.DB, error) {
	db, err := sql.Open("sqlite", path+"?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)&_txlock=immediate")
	if err != nil {
		return nil, err
	}
	// One connection: use cases run one after the other, so two clicks at the
	// same moment cannot take the same place. It also keeps ":memory:" alive.
	// _txlock=immediate gives the same protection if two servers share the file.
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(schema); err != nil {
		db.Close()
		return nil, err
	}
	return db, nil
}

// tx is one use case running in one database transaction.
type tx struct {
	*sql.Tx
	svc *Service
}

// inTx runs a use case in a transaction: everything it wrote is saved when it
// succeeds, and nothing is saved when it is refused or fails.
//
// The methods of tx panic with a dbFailure when the database fails, so the
// business rules stay readable. inTx turns that panic into a normal error.
func inTx[T any](s *Service, useCase func(*tx) (T, error)) (out T, err error) {
	sqlTx, err := s.db.Begin()
	if err != nil {
		return out, err
	}
	defer sqlTx.Rollback() // does nothing after a commit
	defer func() {
		if p := recover(); p != nil {
			failure, ok := p.(dbFailure)
			if !ok {
				panic(p)
			}
			err = fmt.Errorf("database: %w", failure.error)
		}
	}()
	if out, err = useCase(&tx{Tx: sqlTx, svc: s}); err != nil {
		return out, err
	}
	return out, sqlTx.Commit()
}

type dbFailure struct{ error }

func check(err error) {
	if err != nil {
		panic(dbFailure{err})
	}
}

// ---------- reading ----------

// readAll runs a query and reads every row with scan.
func readAll[T any](t *tx, scan func(row func(...any) error) (T, error), query string, args ...any) []T {
	rows, err := t.Query(query, args...)
	check(err)
	defer rows.Close()
	out := []T{}
	for rows.Next() {
		v, err := scan(rows.Scan)
		check(err)
		out = append(out, v)
	}
	check(rows.Err())
	return out
}

// first returns the first item, or nil when there is none.
func first[T any](items []*T) *T {
	if len(items) == 0 {
		return nil
	}
	return items[0]
}

func (t *tx) count(query string, args ...any) int {
	var n int
	check(t.QueryRow("SELECT COUNT(*) FROM "+query, args...).Scan(&n))
	return n
}

// subjects reads subjects; rest is the end of the query (WHERE, ORDER BY).
func (t *tx) subjects(rest string, args ...any) []*subject {
	return readAll(t, func(row func(...any) error) (*subject, error) {
		var sb subject
		var created string
		var submitted sql.NullString
		err := row(&sb.id, &sb.teacherID, &sb.year, &sb.Title, &sb.Description, &sb.ProblemStatement, &sb.Objectives,
			&sb.Technologies, &sb.Skills, &sb.Constraints, &sb.Domain, &sb.Capacity, &sb.status, &sb.decisionReason, &created, &submitted)
		if err != nil {
			return nil, err
		}
		if submitted.Valid {
			at, err := parseTime(submitted.String)
			if err != nil {
				return nil, err
			}
			sb.submittedAt = &at
		}
		sb.createdAt, err = parseTime(created)
		return &sb, err
	}, `SELECT id, teacher_id, year, title, description, problem_statement, objectives, technologies, skills,
		constraints, domain, capacity, status, decision_reason, created_at, submitted_at FROM subjects `+rest, args...)
}

func (t *tx) applications(rest string, args ...any) []*application {
	return readAll(t, func(row func(...any) error) (*application, error) {
		var a application
		var date string
		if err := row(&a.id, &a.subjectID, &a.studentID, &a.motivation, &a.status, &date); err != nil {
			return nil, err
		}
		var err error
		a.date, err = parseTime(date)
		return &a, err
	}, "SELECT id, subject_id, student_id, motivation, status, date FROM applications "+rest, args...)
}

func (t *tx) assignments(rest string, args ...any) []*Assignment {
	return readAll(t, func(row func(...any) error) (*Assignment, error) {
		var as Assignment
		var date string
		if err := row(&as.ID, &as.SubjectID, &as.StudentID, &as.TeacherID, &date); err != nil {
			return nil, err
		}
		var err error
		as.AssignedAt, err = parseTime(date)
		return &as, err
	}, "SELECT id, subject_id, student_id, teacher_id, assigned_at FROM assignments "+rest, args...)
}

func (t *tx) history() []HistoryEntry {
	return readAll(t, func(row func(...any) error) (h HistoryEntry, err error) {
		var date string
		if err = row(&h.ID, &h.Entity, &h.EntityID, &h.Label, &h.Action, &h.Author, &h.OldStatus, &h.NewStatus, &h.Reason, &date); err == nil {
			h.Date, err = parseTime(date)
		}
		return h, err
	}, "SELECT id, entity, entity_id, label, action, author, old_status, new_status, reason, date FROM history ORDER BY id DESC")
}

func (t *tx) events() []Event {
	return readAll(t, func(row func(...any) error) (e Event, err error) {
		var payload, date string
		if err = row(&e.ID, &e.Type, &payload, &date); err == nil {
			e.Date, err = parseTime(date)
		}
		return e, errors.Join(err, json.Unmarshal([]byte(payload), &e.Payload))
	}, "SELECT id, type, payload, date FROM events ORDER BY id DESC")
}

func (t *tx) documents(rest string, args ...any) []*Document {
	return readAll(t, func(row func(...any) error) (*Document, error) {
		var d Document
		var author, date string
		if err := row(&d.ID, &d.assignmentID, &d.Type, &d.Version, &d.FileName, &d.Size, &author, &date); err != nil {
			return nil, err
		}
		u, _ := t.svc.User(author)
		d.UploadedBy = u.Name
		var err error
		d.UploadedAt, err = parseTime(date)
		return &d, err
	}, "SELECT id, assignment_id, type, version, file_name, LENGTH(content), uploaded_by, uploaded_at FROM documents "+rest, args...)
}

func (t *tx) documentContent(id int) (content []byte) {
	check(t.QueryRow("SELECT content FROM documents WHERE id = ?", id).Scan(&content))
	return content
}

func (t *tx) defenses(rest string, args ...any) []*defense {
	return readAll(t, func(row func(...any) error) (*defense, error) {
		var d defense
		return &d, row(&d.id, &d.assignmentID, &d.date, &d.slot, &d.room, &d.status, &d.notes)
	}, "SELECT id, assignment_id, date, slot, room, status, notes FROM defenses "+rest, args...)
}

// jury reads the members of a jury, the president first.
func (t *tx) jury(defenseID int) []JuryMember {
	return readAll(t, func(row func(...any) error) (j JuryMember, err error) {
		var id string
		err = row(&id, &j.President)
		j.Person = t.person(id)
		return j, err
	}, "SELECT teacher_id, president FROM jury_members WHERE defense_id = ? ORDER BY president DESC, rowid", defenseID)
}

// ---------- writing ----------

func (t *tx) run(query string, args ...any) sql.Result {
	res, err := t.Exec(query, args...)
	check(err)
	return res
}

// insert runs an INSERT and returns the new id.
func (t *tx) insert(query string, args ...any) int {
	id, err := t.run(query, args...).LastInsertId()
	check(err)
	return int(id)
}

func (t *tx) insertSubject(sb *subject) {
	sb.id = t.insert(`INSERT INTO subjects (teacher_id, year, title, description, problem_statement, objectives, technologies,
		skills, constraints, domain, capacity, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		sb.teacherID, sb.year, sb.Title, sb.Description, sb.ProblemStatement, sb.Objectives, sb.Technologies,
		sb.Skills, sb.Constraints, sb.Domain, sb.Capacity, sb.status, formatTime(sb.createdAt))
}

func (t *tx) updateSubject(sb *subject) {
	var submitted any
	if sb.submittedAt != nil {
		submitted = formatTime(*sb.submittedAt)
	}
	t.run(`UPDATE subjects SET title = ?, description = ?, problem_statement = ?, objectives = ?, technologies = ?, skills = ?,
		constraints = ?, domain = ?, capacity = ?, status = ?, decision_reason = ?, submitted_at = ? WHERE id = ?`,
		sb.Title, sb.Description, sb.ProblemStatement, sb.Objectives, sb.Technologies, sb.Skills,
		sb.Constraints, sb.Domain, sb.Capacity, sb.status, sb.decisionReason, submitted, sb.id)
}

func (t *tx) insertApplication(a *application) {
	a.id = t.insert("INSERT INTO applications (subject_id, student_id, motivation, status, date) VALUES (?, ?, ?, ?, ?)",
		a.subjectID, a.studentID, a.motivation, a.status, formatTime(a.date))
}

func (t *tx) updateApplication(a *application) {
	t.run("UPDATE applications SET status = ? WHERE id = ?", a.status, a.id)
}

func (t *tx) insertAssignment(as *Assignment) {
	as.ID = t.insert("INSERT INTO assignments (subject_id, student_id, teacher_id, assigned_at) VALUES (?, ?, ?, ?)",
		as.SubjectID, as.StudentID, as.TeacherID, formatTime(as.AssignedAt))
}

func (t *tx) insertDocument(assignmentID int, typ DocumentType, version int, name string, content []byte, author string, at time.Time) int {
	return t.insert(`INSERT INTO documents (assignment_id, type, version, file_name, content, uploaded_by, uploaded_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)`, assignmentID, typ, version, name, content, author, formatTime(at))
}

func (t *tx) insertDefense(d *defense, president string, members []string) {
	d.id = t.insert("INSERT INTO defenses (assignment_id, date, slot, room, status, notes) VALUES (?, ?, ?, ?, ?, ?)",
		d.assignmentID, d.date, d.slot, d.room, d.status, d.notes)
	for i, id := range append([]string{president}, members...) {
		t.run("INSERT INTO jury_members (defense_id, teacher_id, president) VALUES (?, ?, ?)", d.id, id, i == 0)
	}
}

func (t *tx) setDefenseStatus(d *defense, status DefenseStatus) {
	d.status = status
	t.run("UPDATE defenses SET status = ? WHERE id = ?", status, d.id)
}

func (t *tx) insertHistory(h HistoryEntry) {
	t.insert(`INSERT INTO history (entity, entity_id, label, action, author, old_status, new_status, reason, date)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, h.Entity, h.EntityID, h.Label, h.Action, h.Author, h.OldStatus, h.NewStatus, h.Reason, formatTime(h.Date))
}

func (t *tx) insertEvent(e Event) {
	payload, err := json.Marshal(e.Payload)
	check(err)
	t.insert("INSERT INTO events (type, payload, date) VALUES (?, ?, ?)", e.Type, string(payload), formatTime(e.Date))
}

// saveUsers copies the reference users into the database, so the other tables
// can refer to them.
func (t *tx) saveUsers(users []User) {
	for _, u := range users {
		t.run(`INSERT INTO users (id, email, name, role, student_id, program, specialty, group_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT (id) DO UPDATE SET email = excluded.email, name = excluded.name, role = excluded.role, student_id = excluded.student_id,
			program = excluded.program, specialty = excluded.specialty, group_name = excluded.group_name`,
			u.ID, u.Email, u.Name, u.Role, u.StudentID, u.Program, u.Specialty, u.Group)
	}
}

// formerUsers reads the people who are no longer in the reference data.
func (t *tx) formerUsers(current []User) []User {
	people := readAll(t, func(row func(...any) error) (u User, err error) {
		return u, row(&u.ID, &u.Email, &u.Name, &u.Role, &u.StudentID, &u.Program, &u.Specialty, &u.Group)
	}, "SELECT id, email, name, role, student_id, program, specialty, group_name FROM users")
	return slices.DeleteFunc(people, func(u User) bool {
		return slices.ContainsFunc(current, func(c User) bool { return c.ID == u.ID })
	})
}

// Dates are stored as text in UTC, always with the same length so that ORDER BY
// works, and read back in local time.
const timeLayout = "2006-01-02T15:04:05.000000000Z"

func formatTime(at time.Time) string { return at.UTC().Format(timeLayout) }

func parseTime(text string) (time.Time, error) {
	at, err := time.Parse(timeLayout, text)
	return at.Local(), err
}
