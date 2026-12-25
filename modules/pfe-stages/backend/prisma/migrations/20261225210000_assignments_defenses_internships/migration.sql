-- Candidatures, affectations, dossiers, soutenances, relances et stages.

-- Permet à la contrainte d'exclusion des plages de comparer un texte par égalité.
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

CREATE TABLE "pfe_stages"."applications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "subject_id" UUID NOT NULL,
    "student_id" TEXT NOT NULL CHECK ("student_id" ~ '^etu-[0-9]{4}$'),
    "motivation" TEXT NOT NULL CHECK (char_length("motivation") BETWEEN 30 AND 2000),
    "status" TEXT NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'accepted', 'rejected', 'withdrawn')),
    "reason" TEXT CHECK (char_length("reason") <= 2000),
    "auto_reason" TEXT CHECK ("auto_reason" IN ('student_assigned', 'subject_full')),
    "decided_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT "applications_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "applications_auto_reason_when_rejected" CHECK ("auto_reason" IS NULL OR "status" = 'rejected')
);
CREATE UNIQUE INDEX "applications_subject_id_student_id_key" ON "pfe_stages"."applications"("subject_id", "student_id");
CREATE INDEX "applications_student_id_created_at_idx" ON "pfe_stages"."applications"("student_id", "created_at");
CREATE INDEX "applications_subject_id_status_idx" ON "pfe_stages"."applications"("subject_id", "status");
ALTER TABLE "pfe_stages"."applications" ADD CONSTRAINT "applications_subject_id_fkey"
    FOREIGN KEY ("subject_id") REFERENCES "pfe_stages"."subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "pfe_stages"."assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_id" TEXT NOT NULL CHECK ("student_id" ~ '^etu-[0-9]{4}$'),
    "subject_id" UUID NOT NULL,
    "application_id" UUID,
    "status" TEXT NOT NULL DEFAULT 'active' CHECK ("status" IN ('active', 'cancelled')),
    "assigned_by" TEXT NOT NULL,
    "reason" TEXT CHECK (char_length("reason") <= 2000),
    "cancelled_by" TEXT,
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT "assignments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "assignments_cancellation_complete"
        CHECK (("status" = 'cancelled') = ("cancelled_at" IS NOT NULL AND "cancelled_by" IS NOT NULL))
);
CREATE UNIQUE INDEX "assignments_application_id_key" ON "pfe_stages"."assignments"("application_id");
-- Une seule affectation active par étudiant.
CREATE UNIQUE INDEX "assignments_one_active_per_student" ON "pfe_stages"."assignments"("student_id") WHERE (status = 'active');
CREATE INDEX "assignments_subject_id_status_idx" ON "pfe_stages"."assignments"("subject_id", "status");
ALTER TABLE "pfe_stages"."assignments" ADD CONSTRAINT "assignments_subject_id_fkey"
    FOREIGN KEY ("subject_id") REFERENCES "pfe_stages"."subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pfe_stages"."assignments" ADD CONSTRAINT "assignments_application_id_fkey"
    FOREIGN KEY ("application_id") REFERENCES "pfe_stages"."applications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "pfe_stages"."settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT "settings_pkey" PRIMARY KEY ("key")
);

-- 20 Mio par fichier.
CREATE TABLE "pfe_stages"."document_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assignment_id" UUID NOT NULL,
    "type" TEXT NOT NULL CHECK ("type" IN ('authorization', 'thesis', 'plagiarism_report')),
    "version" INTEGER NOT NULL CHECK ("version" >= 1),
    "storage_key" TEXT NOT NULL,
    "file_name" TEXT NOT NULL CHECK (char_length("file_name") BETWEEN 1 AND 255),
    "size" INTEGER NOT NULL CHECK ("size" BETWEEN 1 AND 20971520),
    "sha256" TEXT NOT NULL CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
    "uploaded_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "document_versions_storage_key_key" ON "pfe_stages"."document_versions"("storage_key");
CREATE UNIQUE INDEX "document_versions_assignment_id_type_version_key" ON "pfe_stages"."document_versions"("assignment_id", "type", "version");
ALTER TABLE "pfe_stages"."document_versions" ADD CONSTRAINT "document_versions_assignment_id_fkey"
    FOREIGN KEY ("assignment_id") REFERENCES "pfe_stages"."assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "pfe_stages"."defense_slots" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "room_id" TEXT NOT NULL CHECK ("room_id" ~ '^sal-[a-z0-9-]{2,20}$'),
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT "defense_slots_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "defense_slots_duration" CHECK ("ends_at" > "starts_at" AND "ends_at" - "starts_at" <= interval '8 hours'),
    -- [début, fin) : deux plages qui se suivent ne se chevauchent pas.
    CONSTRAINT "defense_slots_no_overlap"
        EXCLUDE USING gist ("room_id" WITH =, tstzrange("starts_at", "ends_at", '[)') WITH &&)
);
CREATE INDEX "defense_slots_starts_at_idx" ON "pfe_stages"."defense_slots"("starts_at");

CREATE TABLE "pfe_stages"."defenses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assignment_id" UUID NOT NULL,
    "slot_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'scheduled' CHECK ("status" IN ('scheduled', 'held', 'report_submitted', 'archived')),
    "scheduled_by" TEXT NOT NULL,
    "held_at" TIMESTAMPTZ(6),
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT "defenses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "defenses_held_at" CHECK (("status" = 'scheduled') = ("held_at" IS NULL)),
    CONSTRAINT "defenses_archived_at" CHECK (("status" = 'archived') = ("archived_at" IS NOT NULL))
);
CREATE UNIQUE INDEX "defenses_assignment_id_key" ON "pfe_stages"."defenses"("assignment_id");
CREATE UNIQUE INDEX "defenses_slot_id_key" ON "pfe_stages"."defenses"("slot_id");
ALTER TABLE "pfe_stages"."defenses" ADD CONSTRAINT "defenses_assignment_id_fkey"
    FOREIGN KEY ("assignment_id") REFERENCES "pfe_stages"."assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pfe_stages"."defenses" ADD CONSTRAINT "defenses_slot_id_fkey"
    FOREIGN KEY ("slot_id") REFERENCES "pfe_stages"."defense_slots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "pfe_stages"."defense_examiners" (
    "defense_id" UUID NOT NULL,
    "teacher_id" TEXT NOT NULL CHECK ("teacher_id" ~ '^ens-[0-9]{4}$'),
    "role" TEXT NOT NULL CHECK ("role" IN ('president', 'member')),
    CONSTRAINT "defense_examiners_pkey" PRIMARY KEY ("defense_id", "teacher_id")
);
CREATE UNIQUE INDEX "defense_examiners_one_president" ON "pfe_stages"."defense_examiners"("defense_id") WHERE (role = 'president');
CREATE INDEX "defense_examiners_teacher_id_idx" ON "pfe_stages"."defense_examiners"("teacher_id");
ALTER TABLE "pfe_stages"."defense_examiners" ADD CONSTRAINT "defense_examiners_defense_id_fkey"
    FOREIGN KEY ("defense_id") REFERENCES "pfe_stages"."defenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "pfe_stages"."defense_report_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "defense_id" UUID NOT NULL,
    "version" INTEGER NOT NULL CHECK ("version" >= 1),
    "storage_key" TEXT NOT NULL,
    "file_name" TEXT NOT NULL CHECK (char_length("file_name") BETWEEN 1 AND 255),
    "size" INTEGER NOT NULL CHECK ("size" BETWEEN 1 AND 20971520),
    "sha256" TEXT NOT NULL CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
    "uploaded_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT "defense_report_versions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "defense_report_versions_storage_key_key" ON "pfe_stages"."defense_report_versions"("storage_key");
CREATE UNIQUE INDEX "defense_report_versions_defense_id_version_key" ON "pfe_stages"."defense_report_versions"("defense_id", "version");
ALTER TABLE "pfe_stages"."defense_report_versions" ADD CONSTRAINT "defense_report_versions_defense_id_fkey"
    FOREIGN KEY ("defense_id") REFERENCES "pfe_stages"."defenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "pfe_stages"."reminders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assignment_id" UUID NOT NULL,
    "recipient_id" TEXT NOT NULL,
    "documents" TEXT[] CHECK (cardinality("documents") BETWEEN 1 AND 3
        AND "documents" <@ ARRAY['authorization', 'thesis', 'plagiarism_report']::TEXT[]),
    "sent_by" TEXT NOT NULL,
    "sent_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT "reminders_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "reminders_assignment_id_recipient_id_sent_at_idx" ON "pfe_stages"."reminders"("assignment_id", "recipient_id", "sent_at");
ALTER TABLE "pfe_stages"."reminders" ADD CONSTRAINT "reminders_assignment_id_fkey"
    FOREIGN KEY ("assignment_id") REFERENCES "pfe_stages"."assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "pfe_stages"."internships" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assignment_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'submitted' CHECK ("status" IN ('submitted', 'approved', 'rejected', 'withdrawn')),
    "organization_name" TEXT NOT NULL CHECK (char_length("organization_name") BETWEEN 2 AND 200),
    "organization_address" TEXT NOT NULL CHECK (char_length("organization_address") BETWEEN 5 AND 500),
    "organization_country" TEXT NOT NULL DEFAULT 'DZ' CHECK ("organization_country" ~ '^[A-Z]{2}$'),
    "representative_name" TEXT NOT NULL CHECK (char_length("representative_name") BETWEEN 2 AND 200),
    "organization_phone" TEXT NOT NULL DEFAULT '' CHECK ("organization_phone" ~ '^$|^[0-9+ ().-]{6,30}$'),
    "organization_email" TEXT NOT NULL DEFAULT ''
        CHECK ("organization_email" = '' OR (char_length("organization_email") <= 254 AND "organization_email" ~ '^[^@\s]+@[^@\s]+$')),
    "co_supervisor_name" TEXT NOT NULL CHECK (char_length("co_supervisor_name") BETWEEN 2 AND 120),
    "co_supervisor_position" TEXT NOT NULL DEFAULT '' CHECK (char_length("co_supervisor_position") <= 120),
    "co_supervisor_email" TEXT NOT NULL
        CHECK (char_length("co_supervisor_email") <= 254 AND "co_supervisor_email" ~ '^[^@\s]+@[^@\s]+$'),
    "co_supervisor_phone" TEXT NOT NULL DEFAULT '' CHECK ("co_supervisor_phone" ~ '^$|^[0-9+ ().-]{6,30}$'),
    "topic" TEXT NOT NULL CHECK (char_length("topic") BETWEEN 5 AND 200),
    "work_program" TEXT NOT NULL CHECK (char_length("work_program") BETWEEN 20 AND 3000),
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "confidential_report" BOOLEAN NOT NULL DEFAULT false,
    "partnership_confirmed" BOOLEAN,
    "reason" TEXT CHECK (char_length("reason") <= 2000),
    "decided_by" TEXT,
    "decided_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT "internships_pkey" PRIMARY KEY ("id"),
    -- « Une durée de quatre à six mois » (guide de l'étudiant de l'ESTIN), dernier jour inclus.
    CONSTRAINT "internships_duration" CHECK ("ends_on" + 1 >= "starts_on" + interval '4 months'
        AND "ends_on" + 1 <= "starts_on" + interval '6 months'),
    CONSTRAINT "internships_decision_complete"
        CHECK (("status" IN ('approved', 'rejected')) = ("decided_at" IS NOT NULL AND "decided_by" IS NOT NULL)),
    CONSTRAINT "internships_rejected_has_reason" CHECK ("status" <> 'rejected' OR "reason" IS NOT NULL),
    CONSTRAINT "internships_abroad_needs_partnership"
        CHECK ("status" <> 'approved' OR "organization_country" = 'DZ' OR "partnership_confirmed" IS TRUE)
);
-- Un seul stage par PFE (convention, art. 10) ; les déclarations refusées ou retirées restent.
CREATE UNIQUE INDEX "internships_one_open_per_assignment" ON "pfe_stages"."internships"("assignment_id") WHERE (status IN ('submitted', 'approved'));
CREATE INDEX "internships_status_created_at_idx" ON "pfe_stages"."internships"("status", "created_at");
ALTER TABLE "pfe_stages"."internships" ADD CONSTRAINT "internships_assignment_id_fkey"
    FOREIGN KEY ("assignment_id") REFERENCES "pfe_stages"."assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
