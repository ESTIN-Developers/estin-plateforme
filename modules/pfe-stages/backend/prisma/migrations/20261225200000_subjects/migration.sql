-- Sujets, historique, avis et journal d'audit (PFE-02 à PFE-06, PFE-13, PFE-31, PFE-33).
CREATE SCHEMA IF NOT EXISTS "pfe_stages";

CREATE TABLE "pfe_stages"."subjects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "title" TEXT NOT NULL CHECK (char_length("title") BETWEEN 5 AND 200),
    "description" TEXT NOT NULL CHECK (char_length("description") BETWEEN 20 AND 5000),
    "problem" TEXT NOT NULL DEFAULT '' CHECK (char_length("problem") <= 3000),
    "objectives" TEXT NOT NULL DEFAULT '' CHECK (char_length("objectives") <= 3000),
    "technologies" TEXT[] DEFAULT ARRAY[]::TEXT[] CHECK (cardinality("technologies") <= 10),
    "prerequisites" TEXT NOT NULL DEFAULT '' CHECK (char_length("prerequisites") <= 2000),
    "constraints" TEXT NOT NULL DEFAULT '' CHECK (char_length("constraints") <= 2000),
    "domain" TEXT CHECK ("domain" IN ('ai', 'cybersecurity', 'networks', 'software', 'embedded', 'other')),
    "capacity" SMALLINT NOT NULL DEFAULT 1 CHECK ("capacity" BETWEEN 1 AND 3),
    "specialties" TEXT[] DEFAULT ARRAY[]::TEXT[]
        CHECK ("specialties" <@ ARRAY['ai_data_science', 'cybersecurity', 'smart_connected_systems']::TEXT[]),
    "academic_year" TEXT NOT NULL CHECK ("academic_year" ~ '^[0-9]{4}-[0-9]{4}$'),
    "status" TEXT NOT NULL DEFAULT 'draft'
        CHECK ("status" IN ('draft', 'submitted', 'in_review', 'approved', 'rejected', 'changes_requested', 'closed')),
    "reason" TEXT CHECK (char_length("reason") <= 2000),
    "supervisor_id" TEXT NOT NULL CHECK ("supervisor_id" ~ '^ens-[0-9]{4}$'),
    "source_id" UUID,
    "submitted_at" TIMESTAMPTZ(6),
    "decided_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT "subjects_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subjects_rejected_has_reason" CHECK ("status" <> 'rejected' OR "reason" IS NOT NULL)
);
CREATE INDEX "subjects_supervisor_id_academic_year_idx" ON "pfe_stages"."subjects"("supervisor_id", "academic_year");
CREATE INDEX "subjects_academic_year_status_idx" ON "pfe_stages"."subjects"("academic_year", "status");
ALTER TABLE "pfe_stages"."subjects" ADD CONSTRAINT "subjects_source_id_fkey"
    FOREIGN KEY ("source_id") REFERENCES "pfe_stages"."subjects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "pfe_stages"."subject_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "subject_id" UUID NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT "subject_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "subject_events_subject_id_created_at_idx" ON "pfe_stages"."subject_events"("subject_id", "created_at");
ALTER TABLE "pfe_stages"."subject_events" ADD CONSTRAINT "subject_events_subject_id_fkey"
    FOREIGN KEY ("subject_id") REFERENCES "pfe_stages"."subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "pfe_stages"."notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipient_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "params" JSONB NOT NULL DEFAULT '{}',
    "link" TEXT NOT NULL DEFAULT '',
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "notifications_recipient_id_created_at_idx" ON "pfe_stages"."notifications"("recipient_id", "created_at" DESC);

CREATE TABLE "pfe_stages"."audit_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "details" JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof("details") = 'object'),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "audit_events_created_at_id_idx" ON "pfe_stages"."audit_events"("created_at" DESC, "id" DESC);
CREATE INDEX "audit_events_entity_type_entity_id_idx" ON "pfe_stages"."audit_events"("entity_type", "entity_id");

CREATE FUNCTION "pfe_stages"."audit_events_immutable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'audit_events est en ajout seul (% refusé)', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$;
CREATE TRIGGER "audit_events_immutable" BEFORE UPDATE OR DELETE ON "pfe_stages"."audit_events"
    FOR EACH ROW EXECUTE FUNCTION "pfe_stages"."audit_events_immutable"();
