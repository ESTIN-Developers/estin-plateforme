package pfe

import "time"

// Role is a foundation role (provided by A1 once available).
type Role string

const (
	RoleAdmin   Role = "ADMIN_PFE"
	RoleTeacher Role = "ENSEIGNANT"
	RoleStudent Role = "ETUDIANT"
)

// User is a person from the reference data (provided by A2 once available).
type User struct {
	ID        string `json:"id"`
	Email     string `json:"email"`
	Name      string `json:"name"`
	Role      Role   `json:"role"`
	StudentID string `json:"studentId,omitempty"`
	Program   string `json:"program,omitempty"`
	Specialty string `json:"specialty,omitempty"`
	Group     string `json:"group,omitempty"`
	Demo      bool   `json:"-"` // a fictional person: opened without a password
}

// SubjectStatus follows BR2.
type SubjectStatus string

const (
	SubjectDraft            SubjectStatus = "DRAFT"
	SubjectSubmitted        SubjectStatus = "SUBMITTED"
	SubjectUnderReview      SubjectStatus = "UNDER_REVIEW"
	SubjectChangesRequested SubjectStatus = "CHANGES_REQUESTED"
	SubjectValidated        SubjectStatus = "VALIDATED"
	SubjectRejected         SubjectStatus = "REJECTED"
	SubjectClosed           SubjectStatus = "CLOSED"
)

// ApplicationStatus follows BR5.
type ApplicationStatus string

const (
	ApplicationPending   ApplicationStatus = "PENDING"
	ApplicationAccepted  ApplicationStatus = "ACCEPTED"
	ApplicationRejected  ApplicationStatus = "REJECTED"
	ApplicationWithdrawn ApplicationStatus = "WITHDRAWN"
)

// SubjectInput is what a teacher writes (US-03).
type SubjectInput struct {
	Title            string `json:"title"`
	Description      string `json:"description"`
	ProblemStatement string `json:"problemStatement"`
	Objectives       string `json:"objectives"`
	Technologies     string `json:"technologies"`
	Skills           string `json:"skills"`
	Constraints      string `json:"constraints"`
	Domain           string `json:"domain"`
	Capacity         int    `json:"capacity"`
}

// Person is the short public form of a user.
type Person struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
}

// Subject is a subject as seen by callers, with computed fields.
type Subject struct {
	ID int `json:"id"`
	SubjectInput
	TeacherID         string        `json:"teacherId"`
	Year              string        `json:"year"`
	Status            SubjectStatus `json:"status"`
	DecisionReason    string        `json:"decisionReason,omitempty"`
	CreatedAt         time.Time     `json:"createdAt"`
	SubmittedAt       *time.Time    `json:"submittedAt,omitempty"`
	Supervisor        Person        `json:"supervisor"`
	ApplicationsCount int           `json:"applicationsCount"`
	RemainingPlaces   int           `json:"remainingPlaces"`
	Editable          bool          `json:"editable"`
	Full              bool          `json:"full"`
	CanApply          bool          `json:"canApply"`
}

// TeacherDashboard is the "My subjects" screen (UI-1).
type TeacherDashboard struct {
	Subjects  []Subject `json:"subjects"`
	CanCreate bool      `json:"canCreate"`
	Max       int       `json:"maxSubjects"`
	Blocked   string    `json:"createBlockedReason,omitempty"`
	Reminder  string    `json:"reminder,omitempty"`
}

// Application is a student's application, with the context each screen needs.
type Application struct {
	ID           int               `json:"id"`
	SubjectID    int               `json:"subjectId"`
	SubjectTitle string            `json:"subjectTitle"`
	Student      User              `json:"student"`
	Motivation   string            `json:"motivation"`
	Status       ApplicationStatus `json:"status"`
	Date         time.Time         `json:"date"`
	Assigned     bool              `json:"assigned"`
	CanWithdraw  bool              `json:"canWithdraw"`
}

// Assignment is an official supervision (US-14).
type Assignment struct {
	ID         int       `json:"id"`
	SubjectID  int       `json:"subjectId"`
	StudentID  string    `json:"studentId"`
	TeacherID  string    `json:"teacherId"`
	AssignedAt time.Time `json:"assignedAt"`
}

// MyPFE is the "My PFE" screen (US-15, US-20).
type MyPFE struct {
	Assigned   bool      `json:"assigned"`
	Message    string    `json:"message,omitempty"`
	Subject    *Subject  `json:"subject,omitempty"`
	Supervisor *Person   `json:"supervisor,omitempty"`
	AssignedAt time.Time `json:"assignedAt,omitzero"`
	File       *File     `json:"file,omitempty"` // documents and defense
}

// HistoryEntry records a change (BR18).
type HistoryEntry struct {
	ID        int       `json:"id"`
	Entity    string    `json:"entity"`
	EntityID  int       `json:"entityId"`
	Label     string    `json:"label"`
	Action    string    `json:"action"`
	Author    string    `json:"author"`
	OldStatus string    `json:"oldStatus,omitempty"`
	NewStatus string    `json:"newStatus,omitempty"`
	Reason    string    `json:"reason,omitempty"`
	Date      time.Time `json:"date"`
}

// Event is a domain event waiting for A3's event bus.
type Event struct {
	ID      int            `json:"id"`
	Type    string         `json:"type"`
	Payload map[string]any `json:"payload"`
	Date    time.Time      `json:"date"`
}
