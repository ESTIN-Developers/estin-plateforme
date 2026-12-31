package demo

import "gis-estin/pfe/pfe"

type subject struct {
	key, teacher string
	pfe.SubjectInput
}

// Fictional subjects, written the way a teacher would write them.
var subjects = []subject{
	{"qr", "ens-1", pfe.SubjectInput{
		Title: "Student attendance tracking with QR codes", Domain: "Software engineering", Capacity: 2,
		Technologies: "Flutter, Go, PostgreSQL", Skills: "Mobile development, REST APIs", Constraints: "Must work on the phones students already own",
		Description:      "A mobile app where students scan a QR code shown in class, with live attendance lists for teachers.",
		ProblemStatement: "Attendance is taken on paper. It costs ten minutes per class, and the lists are typed again by the administration.",
		Objectives:       "Deliver a mobile app and a teacher dashboard. A class of 40 students must be recorded in under one minute, and a code must not work outside the room.",
	}},
	{"library", "ens-1", pfe.SubjectInput{
		Title: "Library loan management", Domain: "Information systems", Capacity: 1,
		Technologies: "React, Go", Skills: "Web development, databases", Constraints: "Keep the existing book codes",
		Description:      "Replace the paper loan register of the library with a web application and overdue reminders.",
		ProblemStatement: "The register is on paper, so nobody knows which books are late or available without searching by hand.",
		Objectives:       "Build an application to manage loans.",
	}},
	{"events", "ens-1", pfe.SubjectInput{
		Title: "Campus events mobile app", Domain: "Software engineering", Capacity: 1,
		Technologies: "React Native", Skills: "Mobile development",
		Description:      "Let clubs publish campus events and students register for them from their phone.",
		ProblemStatement: "Events are announced on many separate channels, and clubs cannot predict how many students will come.",
		Objectives:       "Deliver one app with an event calendar, registration, and a participant list for organisers.",
	}},
	{"intrusion", "ens-2", pfe.SubjectInput{
		Title: "Intrusion detection on the campus network", Domain: "Security", Capacity: 1,
		Technologies: "Python, Suricata", Skills: "Networks, Linux, data analysis", Constraints: "Work on anonymised traffic only",
		Description:      "Detect suspicious traffic on the campus network and present alerts on a dashboard.",
		ProblemStatement: "Attacks on the campus network are noticed late, usually after a user reports a problem.",
		Objectives:       "Install a detection probe, tune its rules to reduce false alerts, and show ranked alerts to the network team.",
	}},
	{"timetable", "ens-2", pfe.SubjectInput{
		Title: "Timetable generation with constraint solving", Domain: "Optimisation", Capacity: 1,
		Technologies: "Python, OR-Tools", Skills: "Algorithms, mathematical modelling", Constraints: "Use the real room list of the school",
		Description:      "Generate weekly timetables that respect rooms, teachers' availability and group sizes.",
		ProblemStatement: "Timetables are built by hand over several days, and a single change can create new conflicts.",
		Objectives:       "Model the constraints, generate a conflict-free timetable for one semester, and compare it with the current one.",
	}},
	{"chatbot", "ens-3", pfe.SubjectInput{
		Title: "Chatbot for student services", Domain: "Artificial intelligence", Capacity: 1,
		Technologies: "Python, FastAPI", Skills: "Natural language processing, web development", Constraints: "Answers in French and Arabic",
		Description:      "Answer frequent student questions about registration, schedules and documents.",
		ProblemStatement: "Student services answer the same questions every day, and students wait for simple information.",
		Objectives:       "Build a question base with student services, deliver a web chatbot, and measure how many questions it answers correctly.",
	}},
	{"energy", "ens-4", pfe.SubjectInput{
		Title: "Energy monitoring of campus buildings", Domain: "Internet of things", Capacity: 2,
		Technologies: "ESP32, MQTT, Grafana", Skills: "Embedded programming, electronics", Constraints: "Low-cost sensors",
		Description:      "Collect electricity readings with low-cost sensors and show consumption per building.",
		ProblemStatement: "The school pays one electricity bill and cannot tell which building consumes the most, or when.",
		Objectives:       "Equip two buildings with sensors, collect readings every minute, and show consumption by hour and by building.",
	}},
	{"voting", "ens-5", pfe.SubjectInput{
		Title: "Secure e-voting for student elections", Domain: "Security", Capacity: 1,
		Technologies: "Go, PostgreSQL", Skills: "Cryptography, web development", Constraints: "No link between a voter and a ballot",
		Description:      "Run student elections online with verifiable, anonymous ballots.",
		ProblemStatement: "Paper elections are slow to organise, turnout is low, and results are hard to check afterwards.",
		Objectives:       "Design the voting protocol, deliver a working prototype, and let each voter check that their ballot was counted.",
	}},
	{"exams", "ens-3", pfe.SubjectInput{
		Title: "Digitising handwritten exam sheets", Domain: "Artificial intelligence", Capacity: 1,
		Technologies: "Python, PyTorch, OpenCV", Skills: "Machine learning, image processing", Constraints: "A teacher confirms every mark",
		Description:      "Read student numbers and marks from scanned exam sheets, and fill in the mark lists.",
		ProblemStatement: "Marks are copied by hand from exam sheets to spreadsheets, which takes hours and causes mistakes.",
		Objectives:       "Train a digit reader on scanned sheets, flag uncertain readings, and export the mark list for one exam.",
	}},
	{"maintenance", "ens-4", pfe.SubjectInput{
		Title: "Predictive maintenance for lab equipment", Domain: "Internet of things", Capacity: 2,
		Technologies: "Python, MQTT, InfluxDB", Skills: "Data analysis, sensors",
		Description:      "Watch vibration and temperature on lab machines to warn technicians before a failure.",
		ProblemStatement: "Lab machines are repaired after they break, so practical sessions are cancelled at short notice.",
		Objectives:       "Collect data on three machines, detect unusual behaviour, and warn the technician with a clear explanation.",
	}},
	{"signatures", "ens-5", pfe.SubjectInput{
		Title: "Verifiable school certificates", Domain: "Security", Capacity: 1,
		Technologies: "Go, React", Skills: "Cryptography, web development", Constraints: "Verification without an account",
		Description:      "Sign school certificates digitally so that anyone can check them with a QR code.",
		ProblemStatement: "Employers have no quick way to check that a certificate is genuine, and call the school instead.",
		Objectives:       "Sign PDF certificates, publish a verification page, and detect any changed document.",
	}},
}
