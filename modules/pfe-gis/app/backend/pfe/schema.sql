-- Tables of the PFE module (SQLite). They are created at the first start.
-- The CHECK,
-- UNIQUE and REFERENCES lines are a second safety net under the Go rules.

-- Students, teachers and administrators (reference data of team A2).
CREATE TABLE IF NOT EXISTS users (
  id         TEXT PRIMARY KEY,
  email      TEXT NOT NULL,
  name       TEXT NOT NULL,
  role       TEXT NOT NULL CHECK (role IN ('ADMIN_PFE', 'ENSEIGNANT', 'ETUDIANT')),
  student_id TEXT NOT NULL DEFAULT '',
  program    TEXT NOT NULL DEFAULT '',
  specialty  TEXT NOT NULL DEFAULT '',
  group_name TEXT NOT NULL DEFAULT '',
  UNIQUE (email, role) -- a person with two roles has two accounts
);

CREATE TABLE IF NOT EXISTS subjects (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id        TEXT NOT NULL REFERENCES users (id),
  year              TEXT NOT NULL,
  title             TEXT NOT NULL,
  description       TEXT NOT NULL,
  problem_statement TEXT NOT NULL,
  objectives        TEXT NOT NULL,
  technologies      TEXT NOT NULL,
  skills            TEXT NOT NULL,
  constraints       TEXT NOT NULL,
  domain            TEXT NOT NULL,
  capacity          INTEGER NOT NULL CHECK (capacity IN (1, 2)),
  status            TEXT NOT NULL CHECK (status IN ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'CHANGES_REQUESTED', 'VALIDATED', 'REJECTED', 'CLOSED')),
  decision_reason   TEXT NOT NULL DEFAULT '',
  created_at        TEXT NOT NULL,
  submitted_at      TEXT
);
CREATE INDEX IF NOT EXISTS subjects_by_teacher ON subjects (teacher_id);

CREATE TABLE IF NOT EXISTS applications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id INTEGER NOT NULL REFERENCES subjects (id),
  student_id TEXT NOT NULL REFERENCES users (id),
  motivation TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN')),
  date       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS applications_by_student ON applications (student_id);
-- A student applies once to a subject, unless they withdrew.
CREATE UNIQUE INDEX IF NOT EXISTS one_application_per_subject ON applications (subject_id, student_id) WHERE status <> 'WITHDRAWN';

CREATE TABLE IF NOT EXISTS assignments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id  INTEGER NOT NULL REFERENCES subjects (id),
  student_id  TEXT NOT NULL UNIQUE REFERENCES users (id), -- BR9: one assignment per student
  teacher_id  TEXT NOT NULL REFERENCES users (id),
  assigned_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS assignments_by_subject ON assignments (subject_id);

-- The PDF files, kept in the database so one backup saves everything. A
-- replaced document stays as an older version (BR12).
CREATE TABLE IF NOT EXISTS documents (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  assignment_id INTEGER NOT NULL REFERENCES assignments (id),
  type          TEXT NOT NULL CHECK (type IN ('AUTHORIZATION', 'THESIS', 'PLAGIARISM', 'DEFENSE_REPORT')),
  version       INTEGER NOT NULL,
  file_name     TEXT NOT NULL,
  uploaded_by   TEXT NOT NULL REFERENCES users (id),
  uploaded_at   TEXT NOT NULL,
  content       BLOB NOT NULL, -- last, so the other columns are read without it
  UNIQUE (assignment_id, type, version)
);

CREATE TABLE IF NOT EXISTS defenses (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  assignment_id INTEGER NOT NULL UNIQUE REFERENCES assignments (id),
  date          TEXT NOT NULL, -- 2027-06-12
  slot          TEXT NOT NULL, -- 10:00, one hour
  room          TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('SCHEDULED', 'HELD', 'REPORT_UPLOADED')),
  notes         TEXT NOT NULL,
  UNIQUE (date, slot, room) -- BR15: one defense at a time in a room
);

CREATE TABLE IF NOT EXISTS jury_members (
  defense_id INTEGER NOT NULL REFERENCES defenses (id),
  teacher_id TEXT NOT NULL REFERENCES users (id),
  president  INTEGER NOT NULL CHECK (president IN (0, 1)),
  PRIMARY KEY (defense_id, teacher_id)
);

-- BR18. The label and author are kept as text, so an entry stays readable
-- after a draft is deleted.
CREATE TABLE IF NOT EXISTS history (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  entity     TEXT NOT NULL,
  entity_id  INTEGER NOT NULL,
  label      TEXT NOT NULL,
  action     TEXT NOT NULL,
  author     TEXT NOT NULL,
  old_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  reason     TEXT NOT NULL,
  date       TEXT NOT NULL
);

-- Events waiting for team A3's event bus.
CREATE TABLE IF NOT EXISTS events (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  type    TEXT NOT NULL,
  payload TEXT NOT NULL, -- JSON
  date    TEXT NOT NULL
);
