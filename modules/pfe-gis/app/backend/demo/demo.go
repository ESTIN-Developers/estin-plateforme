// Package demo provides fictional school users and a campaign in progress,
// standing in for the reference data of team A2 until it is available.
package demo

import (
	"fmt"
	"time"

	"gis-estin/pfe/pfe"
)

// Users returns the reference users (fictional).
func Users() []pfe.User {
	users := []pfe.User{
		{ID: "adm-1", Email: "admin.pfe@estin.dz", Name: "PFE Office", Role: pfe.RoleAdmin},
		{ID: "ens-1", Email: "k.benali@estin.dz", Name: "Karim Benali", Role: pfe.RoleTeacher},
		{ID: "ens-2", Email: "s.haddad@estin.dz", Name: "Sara Haddad", Role: pfe.RoleTeacher},
		{ID: "ens-3", Email: "m.ouali@estin.dz", Name: "Mourad Ouali", Role: pfe.RoleTeacher},
		{ID: "ens-4", Email: "l.brahimi@estin.dz", Name: "Leila Brahimi", Role: pfe.RoleTeacher},
		{ID: "ens-5", Email: "a.djebbar@estin.dz", Name: "Amine Djebbar", Role: pfe.RoleTeacher},
		{ID: "etu-1", Email: "a.mansouri@estin.dz", Name: "Amina Mansouri", Role: pfe.RoleStudent, StudentID: "2021-0142", Program: "ING", Specialty: "Software Engineering", Group: "G1"},
		{ID: "etu-2", Email: "y.belkacem@estin.dz", Name: "Yacine Belkacem", Role: pfe.RoleStudent, StudentID: "2021-0187", Program: "ING", Specialty: "Software Engineering", Group: "G2"},
		{ID: "etu-3", Email: "n.cherif@estin.dz", Name: "Nour Cherif", Role: pfe.RoleStudent, StudentID: "2022-0033", Program: "Master", Specialty: "Cybersecurity", Group: "M1"},
		{ID: "etu-4", Email: "r.ziani@estin.dz", Name: "Rayan Ziani", Role: pfe.RoleStudent, StudentID: "2021-0201", Program: "ING", Specialty: "Artificial Intelligence", Group: "G1"},
		{ID: "etu-5", Email: "l.hamidi@estin.dz", Name: "Lina Hamidi", Role: pfe.RoleStudent, StudentID: "2021-0156", Program: "ING", Specialty: "Software Engineering", Group: "G2"},
		{ID: "etu-6", Email: "s.kaci@estin.dz", Name: "Sofiane Kaci", Role: pfe.RoleStudent, StudentID: "2021-0219", Program: "ING", Specialty: "Artificial Intelligence", Group: "G1"},
		{ID: "etu-7", Email: "m.taleb@estin.dz", Name: "Meriem Taleb", Role: pfe.RoleStudent, StudentID: "2022-0047", Program: "Master", Specialty: "Cybersecurity", Group: "M1"},
		{ID: "etu-8", Email: "w.saadi@estin.dz", Name: "Walid Saadi", Role: pfe.RoleStudent, StudentID: "2021-0230", Program: "ING", Specialty: "Software Engineering", Group: "G2"},
	}
	for i := range users {
		users[i].Demo = true
	}
	return users
}

// New opens a service with the demo users, and the real people if any. If its database is empty, it adds a campaign in
// progress, so every screen has something to show: subjects at each status, applications, two assignments and
// their defenses, one of them yesterday.
// The steps are dated over the last days instead of all "now".
func New(real []pfe.User, opts ...pfe.Option) (*pfe.Service, error) {
	l := &loader{subjects: map[string]int{}}
	opts = append(opts, pfe.WithClock(func() time.Time { return time.Now().AddDate(0, 0, -l.daysAgo) }))
	svc, err := pfe.New(append(Users(), real...), opts...)
	if err != nil {
		return nil, err
	}
	l.svc = svc
	if empty, err := svc.Empty(); err != nil || !empty {
		return svc, err
	}
	l.run()
	l.daysAgo = 0 // from here on, the service uses the real time
	if l.err != nil {
		return nil, fmt.Errorf("demo data: %w", l.err)
	}
	return l.svc, nil
}

func (l *loader) run() {
	l.daysAgo = 90
	for _, s := range subjects {
		l.create(s)
	}

	// Two projects started early and are finished: their defenses are planned.
	l.daysAgo = 88
	l.submit("ens-2", "intrusion")
	l.submit("ens-4", "energy")
	l.daysAgo = 86
	l.decide("intrusion", pfe.DecisionValidate, "")
	l.decide("energy", pfe.DecisionValidate, "")
	l.daysAgo = 84
	l.apply("etu-3", "intrusion", "Network security is my specialty in the Master. I have already used Suricata in a lab project.")
	l.apply("etu-5", "energy", "I follow our own electricity use at home with an ESP32. Doing it for a whole campus is the project I was hoping for.")
	l.daysAgo = 82
	l.accept("ens-2", "intrusion", "etu-3")
	l.assign("ens-2", "intrusion", "etu-3")
	l.accept("ens-4", "energy", "etu-5")
	l.assign("ens-4", "energy", "etu-5")

	l.daysAgo = 14
	l.file("ens-2", "etu-3")
	l.daysAgo = 12
	l.defense("etu-3", l.day(-1), "10:00", "Room B12", "ens-1", "ens-4", "ens-5") // Karim, the president, still has to mark it as held

	l.daysAgo = 10
	l.submit("ens-1", "qr", "library")
	l.submit("ens-4", "maintenance")
	l.submit("ens-5", "voting", "signatures")
	l.submit("ens-3", "exams")

	l.daysAgo = 8
	for _, key := range []string{"qr", "maintenance", "voting", "signatures", "exams"} {
		l.decide(key, pfe.DecisionValidate, "")
	}
	l.decide("library", pfe.DecisionChanges, "Please make the objectives more precise: what will be delivered, and how will you measure it?")

	l.daysAgo = 6
	l.apply("etu-1", "qr", "I built a small QR attendance app for our coding club last year. I would like to turn that idea into something teachers can rely on every day.")

	l.daysAgo = 5
	l.file("ens-4", "etu-5")

	l.daysAgo = 4
	l.defense("etu-5", l.day(8), "10:00", "Amphi A", "ens-2", "ens-3", "ens-5")
	l.apply("etu-2", "qr", "I want to work on mobile development, and I know Flutter from two personal projects.")
	l.submit("ens-2", "timetable")

	l.daysAgo = 3
	l.accept("ens-1", "qr", "etu-1") // Karim still has to confirm this assignment

	l.daysAgo = 2
	l.apply("etu-6", "exams", "I trained a digit recogniser during my internship. I would like to test the idea on real exam sheets.")

	l.daysAgo = 1
	l.apply("etu-4", "qr", "Mobile apps for campus life are what I want to build after school. I can work on the scanner and the teacher's live list.")
	l.submit("ens-3", "chatbot")
}

// loader plays the campaign through the service, exactly as users would,
// and stops at the first error.
type loader struct {
	svc      *pfe.Service
	subjects map[string]int // short key -> subject id
	daysAgo  int
	err      error
}

func (l *loader) user(id string) pfe.User { u, _ := l.svc.User(id); return u }

func (l *loader) do(step func() error) {
	if l.err == nil {
		l.err = step()
	}
}

// day gives the date in n days from today.
func (l *loader) day(n int) string { return time.Now().AddDate(0, 0, n).Format(time.DateOnly) }

// file uploads the 3 documents of a student.
func (l *loader) file(teacher, student string) {
	l.do(func() error {
		mine, err := l.svc.AssignmentOf(l.user(student), "")
		if err != nil {
			return err
		}
		name, id := l.user(student).Name, mine.File.AssignmentID
		for _, d := range []struct {
			by, title, file string
			typ             pfe.DocumentType
		}{
			{teacher, "Defense authorization", "authorization.pdf", pfe.DocumentAuthorization},
			{student, "Final thesis", "thesis.pdf", pfe.DocumentThesis},
			{student, "Plagiarism report", "plagiarism-report.pdf", pfe.DocumentPlagiarism},
		} {
			content := PDF(d.title, "Student: "+name, "Subject: "+mine.Subject.Title, "Fictional document, for the demo.")
			if _, err := l.svc.UploadDocument(l.user(d.by), id, d.typ, d.file, content); err != nil {
				return err
			}
		}
		return nil
	})
}

func (l *loader) defense(student, date, slot, room, president string, members ...string) {
	l.do(func() error {
		mine, err := l.svc.AssignmentOf(l.user(student), "")
		if err != nil {
			return err
		}
		_, err = l.svc.ScheduleDefense(l.user("adm-1"), pfe.DefenseInput{AssignmentID: mine.File.AssignmentID, Date: date, Slot: slot, Room: room, President: president, Members: members})
		return err
	})
}

func (l *loader) create(s subject) {
	l.do(func() error {
		sb, err := l.svc.CreateSubject(l.user(s.teacher), s.SubjectInput)
		l.subjects[s.key] = sb.ID
		return err
	})
}

func (l *loader) submit(teacher string, keys ...string) {
	for _, key := range keys {
		l.do(func() error { _, err := l.svc.SubmitSubject(l.user(teacher), l.subjects[key]); return err })
	}
}

func (l *loader) decide(key string, d pfe.Decision, reason string) {
	l.do(func() error { _, err := l.svc.ReviewSubject(l.user("adm-1"), l.subjects[key]); return err })
	l.do(func() error { _, err := l.svc.DecideSubject(l.user("adm-1"), l.subjects[key], d, reason); return err })
}

func (l *loader) apply(student, key, motivation string) {
	l.do(func() error { _, err := l.svc.Apply(l.user(student), l.subjects[key], motivation); return err })
}

func (l *loader) accept(teacher, key, student string) {
	l.do(func() error {
		_, err := l.svc.DecideApplication(l.user(teacher), l.application(teacher, key, student), true)
		return err
	})
}

func (l *loader) assign(teacher, key, student string) {
	l.do(func() error {
		_, err := l.svc.Assign(l.user(teacher), l.application(teacher, key, student))
		return err
	})
}

// application finds the id of a student's application to a subject.
func (l *loader) application(teacher, key, student string) int {
	_, apps, _ := l.svc.SubjectApplications(l.user(teacher), l.subjects[key], "")
	for _, a := range apps {
		if a.Student.ID == student {
			return a.ID
		}
	}
	return 0
}
