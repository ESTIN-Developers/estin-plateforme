package pfe

import (
	"bytes"
	"fmt"
	"path"
	"slices"
	"strings"
	"time"
	"unicode"
)

// MaxDocumentSize is the largest accepted PDF, 10 MB (BR12, decision D8).
const MaxDocumentSize = 10 << 20

// DocumentType names a document of a PFE file.
type DocumentType string

const (
	DocumentAuthorization DocumentType = "AUTHORIZATION"
	DocumentThesis        DocumentType = "THESIS"
	DocumentPlagiarism    DocumentType = "PLAGIARISM"
	DocumentReport        DocumentType = "DEFENSE_REPORT"
)

// requiredDocuments must all be present before the defense (BR13).
var requiredDocuments = []MissingDocument{
	{DocumentAuthorization, "defense authorization", "supervisor"},
	{DocumentThesis, "thesis", "student"},
	{DocumentPlagiarism, "plagiarism report", "student"},
}

// MissingDocument is a required document that is not there yet, and who must
// upload it (US-21).
type MissingDocument struct {
	Type     DocumentType `json:"type"`
	Name     string       `json:"name"`
	Expected string       `json:"expected"` // "supervisor" or "student"
}

// Document describes an uploaded PDF. Its content is read with OpenDocument.
type Document struct {
	ID           int          `json:"id"`
	Type         DocumentType `json:"type"`
	FileName     string       `json:"fileName"`
	Size         int          `json:"size"`
	Version      int          `json:"version"`
	UploadedBy   string       `json:"uploadedBy"`
	UploadedAt   time.Time    `json:"uploadedAt"`
	assignmentID int
}

// File is the PFE file of an assigned student: the latest version of each
// document, what is missing, and the defense.
type File struct {
	AssignmentID int               `json:"assignmentId"`
	Student      User              `json:"student"`
	Subject      string            `json:"subject"`
	Supervisor   Person            `json:"supervisor"`
	Documents    []Document        `json:"documents"`
	Missing      []MissingDocument `json:"missing"`
	Complete     bool              `json:"complete"`
	CanUpload    []DocumentType    `json:"canUpload"` // what the person who asks can upload now
	Defense      *Defense          `json:"defense,omitempty"`
}

// FileState filters the file list.
type FileState string

const (
	FilesAll        FileState = ""
	FilesComplete   FileState = "complete"
	FilesIncomplete FileState = "incomplete"
)

// ---------- US-21: track files ----------

// Files lists the PFE files by student name: all of them for the
// administrator, and their own students' for a teacher.
func (s *Service) Files(actor User, state FileState) ([]File, error) {
	return inTx(s, func(t *tx) ([]File, error) {
		if err := need(actor, RoleAdmin, RoleTeacher); err != nil {
			return nil, err
		}
		out := []File{}
		for _, as := range t.assignments("ORDER BY id") {
			if actor.Role == RoleTeacher && as.TeacherID != actor.ID {
				continue
			}
			f := t.file(as, actor)
			if state == FilesAll || f.Complete == (state == FilesComplete) {
				out = append(out, f)
			}
		}
		slices.SortStableFunc(out, func(a, b File) int { return strings.Compare(a.Student.Name, b.Student.Name) })
		return out, nil
	})
}

// ---------- US-19, US-20: upload documents ----------

// UploadDocument adds the authorization (supervisor), or the thesis or the
// plagiarism report (student). A second upload is a new version (BR10 → BR12).
func (s *Service) UploadDocument(actor User, assignmentID int, typ DocumentType, name string, content []byte) (File, error) {
	return inTx(s, func(t *tx) (File, error) {
		if err := need(actor, RoleTeacher, RoleStudent); err != nil {
			return File{}, err
		}
		as := first(t.assignments("WHERE id = ?", assignmentID))
		if as == nil {
			return File{}, notFound("PFE file")
		}
		before := t.file(as, actor)
		switch typ {
		case DocumentAuthorization:
			if as.TeacherID != actor.ID {
				return File{}, forbidden("Only the supervisor can upload the defense authorization")
			}
		case DocumentThesis, DocumentPlagiarism:
			if as.StudentID != actor.ID {
				return File{}, forbidden("Only the student can upload this document")
			}
			if before.lacks(DocumentAuthorization) {
				return File{}, conflict("AUTHORIZATION_MISSING", "Your supervisor must upload the defense authorization first")
			}
		default:
			return File{}, invalid("VALIDATION", "Unknown document type", nil)
		}
		if before.Defense != nil {
			return File{}, conflict("FILE_LOCKED", "The defense is scheduled: the documents can no longer be replaced")
		}
		if err := t.saveDocument(actor, as, typ, name, content); err != nil {
			return File{}, err
		}
		after := t.file(as, actor)
		if typ == DocumentAuthorization && before.lacks(DocumentAuthorization) {
			t.emit("pfe.document.expected", map[string]any{"assignmentId": as.ID, "studentId": as.StudentID, "documents": []DocumentType{DocumentThesis, DocumentPlagiarism}})
		}
		if after.Complete && !before.Complete {
			t.emit("pfe.file.complete", map[string]any{"assignmentId": as.ID, "studentId": as.StudentID})
		}
		return after, nil
	})
}

// OpenDocument returns a PDF to the people concerned: the administrator, the
// student, the supervisor and the jury.
func (s *Service) OpenDocument(actor User, id int) (Document, []byte, error) {
	var content []byte
	doc, err := inTx(s, func(t *tx) (Document, error) {
		if err := need(actor, RoleAdmin, RoleTeacher, RoleStudent); err != nil {
			return Document{}, err
		}
		doc := first(t.documents("WHERE id = ?", id))
		if doc == nil {
			return Document{}, notFound("Document")
		}
		as := first(t.assignments("WHERE id = ?", doc.assignmentID))
		onJury := t.count("jury_members j JOIN defenses d ON d.id = j.defense_id WHERE d.assignment_id = ? AND j.teacher_id = ?", as.ID, actor.ID) > 0
		if actor.Role != RoleAdmin && as.StudentID != actor.ID && as.TeacherID != actor.ID && !onJury {
			return Document{}, forbidden("This document belongs to another PFE file")
		}
		content = t.documentContent(id)
		return *doc, nil
	})
	return doc, content, err
}

// ---------- internals ----------

func (f File) lacks(typ DocumentType) bool {
	return slices.ContainsFunc(f.Missing, func(m MissingDocument) bool { return m.Type == typ })
}

// missingText lists what is missing, for a message.
func (f File) missingText() string {
	var names []string
	for _, m := range f.Missing {
		names = append(names, m.Name+" ("+m.Expected+")")
	}
	return strings.Join(names, ", ")
}

// file gathers the PFE file of an assignment, as seen by actor.
func (t *tx) file(as *Assignment, actor User) File {
	student, _ := t.svc.User(as.StudentID)
	sb, _ := t.subject(as.SubjectID)
	f := File{AssignmentID: as.ID, Student: student, Subject: sb.Title, Supervisor: t.person(as.TeacherID),
		Documents: t.latestDocuments(as.ID), Missing: []MissingDocument{}, CanUpload: []DocumentType{}}
	for _, r := range requiredDocuments {
		if !slices.ContainsFunc(f.Documents, func(d Document) bool { return d.Type == r.Type }) {
			f.Missing = append(f.Missing, r)
		}
	}
	f.Complete = len(f.Missing) == 0
	if d := first(t.defenses("WHERE assignment_id = ?", as.ID)); d != nil {
		v := t.defenseView(d, actor)
		f.Defense = &v
	} else if actor.ID == as.TeacherID {
		f.CanUpload = append(f.CanUpload, DocumentAuthorization)
	} else if actor.ID == as.StudentID && !f.lacks(DocumentAuthorization) {
		f.CanUpload = append(f.CanUpload, DocumentThesis, DocumentPlagiarism)
	}
	return f
}

// saveDocument checks the PDF (BR12), then saves it as the next version.
func (t *tx) saveDocument(actor User, as *Assignment, typ DocumentType, name string, content []byte) error {
	if len(content) > MaxDocumentSize {
		return invalid("FILE_TOO_LARGE", "This file is over 10 MB. Upload a smaller PDF", nil)
	}
	if !bytes.HasPrefix(content, []byte("%PDF-")) { // the content, because a name can lie
		return invalid("NOT_A_PDF", "Only PDF files are accepted", nil)
	}
	version := 1 + t.count("documents WHERE assignment_id = ? AND type = ?", as.ID, typ)
	id := t.insertDocument(as.ID, typ, version, cleanName(name), content, actor.ID, t.svc.now())
	action := "UPLOAD_"
	if version > 1 {
		action = "REPLACE_"
	}
	t.log("Document", id, action+string(typ), actor, "", "", "")
	return nil
}

// cleanName keeps only the name of the file, without folders or control
// characters, at a reasonable length.
func cleanName(name string) string {
	name = path.Base(strings.ReplaceAll(name, `\`, "/"))
	name = strings.TrimSpace(strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || r == '"' {
			return -1
		}
		return r
	}, name))
	name = strings.TrimSuffix(strings.TrimSuffix(name, ".pdf"), ".PDF")
	if r := []rune(name); len(r) > 100 {
		name = string(r[:100])
	}
	if name == "" || name == "." || name == "/" {
		name = "document"
	}
	return fmt.Sprintf("%s.pdf", name)
}

func (t *tx) person(id string) Person {
	u, _ := t.svc.User(id)
	return Person{ID: u.ID, Name: u.Name, Email: u.Email}
}

// latestDocuments reads the last version of each document.
func (t *tx) latestDocuments(assignmentID int) []Document {
	out := []Document{}
	for _, d := range t.documents(`WHERE assignment_id = ? AND version = (SELECT MAX(version) FROM documents o
		WHERE o.assignment_id = documents.assignment_id AND o.type = documents.type)
		ORDER BY INSTR('AUTHORIZATION THESIS PLAGIARISM DEFENSE_REPORT', type)`, assignmentID) {
		out = append(out, *d)
	}
	return out
}
