-- Schéma initial du module PFE IRIS (`pfe_iris`).
-- Inclut toutes les contraintes CHECK et les index uniques partiels requis par les règles métier.

CREATE SCHEMA IF NOT EXISTS "pfe_iris";

-- 1. Sujets de PFE
CREATE TABLE "pfe_iris"."subjects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "problem" TEXT NOT NULL,
    "objectives" TEXT NOT NULL,
    "expected_results" TEXT NOT NULL,
    "technologies" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "domain" TEXT NOT NULL,
    "prerequisites" TEXT,
    "constraints" TEXT,
    "capacity" SMALLINT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "supervisor_id" TEXT NOT NULL,
    "academic_year_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subjects_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subjects_capacity_check" CHECK ("capacity" IS NULL OR ("capacity" BETWEEN 1 AND 3)),
    CONSTRAINT "subjects_status_check" CHECK ("status" IN ('draft', 'submitted', 'in_review', 'validated', 'to_revise', 'rejected', 'closed'))
);

CREATE INDEX "subjects_academic_year_id_status_idx" ON "pfe_iris"."subjects"("academic_year_id", "status");
CREATE INDEX "subjects_supervisor_id_academic_year_id_idx" ON "pfe_iris"."subjects"("supervisor_id", "academic_year_id");

-- 2. Historique des décisions sur les sujets
CREATE TABLE "pfe_iris"."subject_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "subject_id" UUID NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subject_events_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subject_events_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "pfe_iris"."subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "subject_events_to_status_check" CHECK ("to_status" IN ('draft', 'submitted', 'in_review', 'validated', 'to_revise', 'rejected', 'closed')),
    CONSTRAINT "subject_events_from_status_check" CHECK ("from_status" IS NULL OR "from_status" IN ('draft', 'submitted', 'in_review', 'validated', 'to_revise', 'rejected', 'closed'))
);

CREATE INDEX "subject_events_subject_id_created_at_idx" ON "pfe_iris"."subject_events"("subject_id", "created_at");

-- 3. Candidatures (retrait permet de recandidater : unicité partielle sur pending/accepted)
CREATE TABLE "pfe_iris"."applications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "subject_id" UUID NOT NULL,
    "student_id" TEXT NOT NULL,
    "motivation" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "decided_by" TEXT,
    "decided_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "applications_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "applications_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "pfe_iris"."subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "applications_status_check" CHECK ("status" IN ('pending', 'accepted', 'rejected', 'withdrawn'))
);

CREATE UNIQUE INDEX "applications_active_student_subject_key"
    ON "pfe_iris"."applications"("student_id", "subject_id")
    WHERE "status" IN ('pending', 'accepted');
CREATE INDEX "applications_student_id_status_idx" ON "pfe_iris"."applications"("student_id", "status");
CREATE INDEX "applications_subject_id_status_idx" ON "pfe_iris"."applications"("subject_id", "status");

-- 4. Affectations (une seule affectation active par étudiant et année universitaire)
CREATE TABLE "pfe_iris"."assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "subject_id" UUID NOT NULL,
    "student_id" TEXT NOT NULL,
    "supervisor_id" TEXT NOT NULL,
    "academic_year_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "cancelled_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "assignments_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "pfe_iris"."subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "assignments_status_check" CHECK ("status" IN ('active', 'cancelled'))
);

CREATE UNIQUE INDEX "assignments_active_student_year_key"
    ON "pfe_iris"."assignments"("student_id", "academic_year_id")
    WHERE "status" = 'active';
CREATE INDEX "assignments_subject_id_status_idx" ON "pfe_iris"."assignments"("subject_id", "status");
CREATE INDEX "assignments_supervisor_id_academic_year_id_idx" ON "pfe_iris"."assignments"("supervisor_id", "academic_year_id");

-- 5. Documents de dossier et versions immuables
CREATE TABLE "pfe_iris"."documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assignment_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "documents_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "pfe_iris"."assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "documents_type_check" CHECK ("type" IN ('authorization', 'thesis', 'plagiarism_report'))
);

CREATE UNIQUE INDEX "documents_assignment_id_type_key" ON "pfe_iris"."documents"("assignment_id", "type");

CREATE TABLE "pfe_iris"."document_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "document_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "file_name" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "uploaded_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "document_versions_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "pfe_iris"."documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "document_versions_version_check" CHECK ("version" >= 1),
    CONSTRAINT "document_versions_size_check" CHECK ("size_bytes" > 0)
);

CREATE UNIQUE INDEX "document_versions_storage_key_key" ON "pfe_iris"."document_versions"("storage_key");
CREATE UNIQUE INDEX "document_versions_document_id_version_key" ON "pfe_iris"."document_versions"("document_id", "version");

-- 6. Créneaux, éligibilité jury (non éligible par défaut) et indisponibilités
CREATE TABLE "pfe_iris"."time_slots" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "label" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "time_slots_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "time_slots_range_check" CHECK ("ends_at" > "starts_at")
);

CREATE INDEX "time_slots_starts_at_ends_at_idx" ON "pfe_iris"."time_slots"("starts_at", "ends_at");

CREATE TABLE "pfe_iris"."teacher_eligibility" (
    "teacher_id" TEXT NOT NULL,
    "eligible" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "teacher_eligibility_pkey" PRIMARY KEY ("teacher_id")
);

CREATE TABLE "pfe_iris"."teacher_unavailability" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "teacher_id" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "teacher_unavailability_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "teacher_unavailability_range_check" CHECK ("ends_at" > "starts_at")
);

CREATE INDEX "teacher_unavailability_teacher_id_starts_at_ends_at_idx" ON "pfe_iris"."teacher_unavailability"("teacher_id", "starts_at", "ends_at");

-- 7. Soutenances (unicité partielle sur les soutenances non annulées), jury et rapports PDF
CREATE TABLE "pfe_iris"."defenses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assignment_id" UUID NOT NULL,
    "room_id" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'scheduled',
    "cancelled_reason" TEXT,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "defenses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "defenses_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "pfe_iris"."assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "defenses_range_check" CHECK ("ends_at" > "starts_at"),
    CONSTRAINT "defenses_status_check" CHECK ("status" IN ('scheduled', 'held', 'report_submitted', 'cancelled'))
);

CREATE UNIQUE INDEX "defenses_non_cancelled_assignment_key"
    ON "pfe_iris"."defenses"("assignment_id")
    WHERE "status" != 'cancelled';
CREATE INDEX "defenses_room_id_starts_at_ends_at_idx" ON "pfe_iris"."defenses"("room_id", "starts_at", "ends_at");
CREATE INDEX "defenses_status_idx" ON "pfe_iris"."defenses"("status");

CREATE TABLE "pfe_iris"."jury_members" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "defense_id" UUID NOT NULL,
    "teacher_id" TEXT NOT NULL,
    "is_president" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "jury_members_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "jury_members_defense_id_fkey" FOREIGN KEY ("defense_id") REFERENCES "pfe_iris"."defenses"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "jury_members_defense_id_teacher_id_key" ON "pfe_iris"."jury_members"("defense_id", "teacher_id");
CREATE INDEX "jury_members_teacher_id_idx" ON "pfe_iris"."jury_members"("teacher_id");

CREATE TABLE "pfe_iris"."defense_report_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "defense_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "file_name" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "uploaded_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "defense_report_versions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "defense_report_versions_defense_id_fkey" FOREIGN KEY ("defense_id") REFERENCES "pfe_iris"."defenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "defense_report_versions_version_check" CHECK ("version" >= 1),
    CONSTRAINT "defense_report_versions_size_check" CHECK ("size_bytes" > 0)
);

CREATE UNIQUE INDEX "defense_report_versions_storage_key_key" ON "pfe_iris"."defense_report_versions"("storage_key");
CREATE UNIQUE INDEX "defense_report_versions_defense_id_version_key" ON "pfe_iris"."defense_report_versions"("defense_id", "version");

-- 8. Notifications et journal d'audit append-only
CREATE TABLE "pfe_iris"."notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipient_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "link" TEXT,
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "notifications_recipient_id_read_at_created_at_idx" ON "pfe_iris"."notifications"("recipient_id", "read_at", "created_at");

CREATE TABLE "pfe_iris"."audit_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "details" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "audit_events_entity_entity_id_created_at_idx" ON "pfe_iris"."audit_events"("entity", "entity_id", "created_at");
CREATE INDEX "audit_events_actor_id_created_at_idx" ON "pfe_iris"."audit_events"("actor_id", "created_at");
