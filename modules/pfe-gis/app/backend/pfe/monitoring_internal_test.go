package pfe

import "testing"

// Assign never goes over the capacity (BR8), so this test adds the extra
// student directly, as wrong imported data would.
func TestUS16_AC3_TooManyStudentsIsFlagged(t *testing.T) {
	admin := User{ID: "a", Role: RoleAdmin}
	s, err := New([]User{admin, {ID: "t", Email: "t", Role: RoleTeacher}, {ID: "s1", Email: "s1", Role: RoleStudent}, {ID: "s2", Email: "s2", Role: RoleStudent}})
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	insert := func(step func(*tx)) {
		if _, err := inTx(s, func(t *tx) (none, error) { step(t); return none{}, nil }); err != nil {
			t.Fatal(err)
		}
	}
	insert(func(t *tx) {
		t.insertSubject(&subject{teacherID: "t", status: SubjectClosed, SubjectInput: SubjectInput{Capacity: 1}})
		t.insertAssignment(&Assignment{SubjectID: 1, StudentID: "s1", TeacherID: "t"})
	})
	flagged := func() bool {
		o, err := s.Overview(admin, "")
		if err != nil {
			t.Fatal(err)
		}
		return o.Projects[0].Inconsistent
	}
	if flagged() {
		t.Error("1 student for 1 place is correct")
	}
	insert(func(t *tx) { t.insertAssignment(&Assignment{SubjectID: 1, StudentID: "s2", TeacherID: "t"}) })
	if !flagged() {
		t.Error("2 students for 1 place must be flagged")
	}
}
