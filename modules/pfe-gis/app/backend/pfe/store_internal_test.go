package pfe

import (
	"strings"
	"testing"
)

// When a step fails, nothing of the use case is saved.
func TestFailedUseCaseSavesNothing(t *testing.T) {
	teacher := User{ID: "t", Email: "t", Role: RoleTeacher}
	s, err := New([]User{teacher})
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	_, err = inTx(s, func(t *tx) (none, error) {
		t.insertSubject(&subject{teacherID: "t", status: SubjectDraft, SubjectInput: SubjectInput{Title: "ok", Capacity: 1}})
		t.insertSubject(&subject{teacherID: "nobody", status: SubjectDraft, SubjectInput: SubjectInput{Title: "bad", Capacity: 1}})
		return none{}, nil
	})
	if err == nil || !strings.Contains(err.Error(), "FOREIGN KEY") {
		t.Fatalf("expected a foreign key error, got %v", err)
	}
	if _, ok := AsError(err); ok {
		t.Error("a database failure is not a business refusal")
	}
	d, err := s.TeacherSubjects(teacher)
	if err != nil || len(d.Subjects) != 0 {
		t.Errorf("nothing must be saved, got %d subjects, %v", len(d.Subjects), err)
	}
}
