-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "materiel";

-- CreateEnum
CREATE TYPE "materiel"."lab_role" AS ENUM ('admin', 'team_lead', 'permanent', 'associate', 'guest');

-- CreateEnum
CREATE TYPE "materiel"."reference_kind" AS ENUM ('category', 'location', 'component_type', 'storage');

-- CreateEnum
CREATE TYPE "materiel"."equipment_state" AS ENUM ('available', 'in_use', 'broken', 'under_maintenance', 'retired');

-- CreateEnum
CREATE TYPE "materiel"."movement_type" AS ENUM ('assignment', 'return', 'relocation');

-- CreateEnum
CREATE TYPE "materiel"."stock_movement_type" AS ENUM ('entry', 'adjustment', 'loan', 'return', 'delivery');

-- CreateEnum
CREATE TYPE "materiel"."request_type" AS ENUM ('new_equipment', 'restocking', 'other');

-- CreateEnum
CREATE TYPE "materiel"."request_status" AS ENUM ('pending', 'approved', 'in_progress', 'delivered', 'refused');

-- CreateEnum
CREATE TYPE "materiel"."anomaly_status" AS ENUM ('reported', 'in_progress', 'resolved');

-- CreateEnum
CREATE TYPE "materiel"."intervention_type" AS ENUM ('diagnosis', 'repair', 'preventive', 'other');

-- CreateEnum
CREATE TYPE "materiel"."notification_type" AS ENUM ('low_stock', 'anomaly_reported', 'anomaly_updated', 'request_submitted', 'request_updated', 'maintenance_due');

-- CreateEnum
CREATE TYPE "materiel"."journal_outcome" AS ENUM ('success', 'refused');

-- CreateTable
CREATE TABLE "materiel"."members" (
    "person_id" VARCHAR(40) NOT NULL,
    "role" "materiel"."lab_role" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "members_pkey" PRIMARY KEY ("person_id")
);

-- CreateTable
CREATE TABLE "materiel"."reference_values" (
    "id" UUID NOT NULL,
    "kind" "materiel"."reference_kind" NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "label_key" VARCHAR(80) NOT NULL,

    CONSTRAINT "reference_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."equipment" (
    "id" UUID NOT NULL,
    "designation" VARCHAR(150) NOT NULL,
    "reference" VARCHAR(50) NOT NULL,
    "reference_key" VARCHAR(50) NOT NULL,
    "category_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "supplier" VARCHAR(150),
    "acquired_on" DATE,
    "state" "materiel"."equipment_state" NOT NULL,
    "current_user_id" VARCHAR(40),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."equipment_movements" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "type" "materiel"."movement_type" NOT NULL,
    "user_id" VARCHAR(40),
    "from_location_id" UUID,
    "to_location_id" UUID,
    "author_id" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."components" (
    "id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "type_id" UUID NOT NULL,
    "storage_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "threshold" INTEGER NOT NULL,
    "entered_on" DATE NOT NULL,
    "last_exit_on" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."stock_movements" (
    "id" UUID NOT NULL,
    "component_id" UUID NOT NULL,
    "type" "materiel"."stock_movement_type" NOT NULL,
    "delta" INTEGER NOT NULL,
    "quantity_after" INTEGER NOT NULL,
    "author_id" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."loans" (
    "id" UUID NOT NULL,
    "component_id" UUID NOT NULL,
    "borrower_id" VARCHAR(40) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "returned_quantity" INTEGER NOT NULL DEFAULT 0,
    "borrowed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "loans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."loan_returns" (
    "id" UUID NOT NULL,
    "loan_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "author_id" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loan_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."stock_alerts" (
    "id" UUID NOT NULL,
    "component_id" UUID NOT NULL,
    "open_key" UUID,
    "quantity" INTEGER NOT NULL,
    "threshold" INTEGER NOT NULL,
    "opened_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "stock_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."requests" (
    "id" UUID NOT NULL,
    "type" "materiel"."request_type" NOT NULL,
    "designation" VARCHAR(150) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "justification" VARCHAR(2000) NOT NULL,
    "requester_id" VARCHAR(40) NOT NULL,
    "status" "materiel"."request_status" NOT NULL DEFAULT 'pending',
    "decision_reason" VARCHAR(1000),
    "integrated_quantity" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."request_events" (
    "id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "status" "materiel"."request_status" NOT NULL,
    "author_id" VARCHAR(40) NOT NULL,
    "reason" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "request_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."request_integrations" (
    "id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "equipment_id" UUID,
    "component_id" UUID,
    "quantity" INTEGER NOT NULL,
    "author_id" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "request_integrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."anomalies" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "reporter_id" VARCHAR(40) NOT NULL,
    "status" "materiel"."anomaly_status" NOT NULL DEFAULT 'reported',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "handled_by_id" VARCHAR(40),
    "handled_at" TIMESTAMPTZ(3),
    "resolved_by_id" VARCHAR(40),
    "resolved_at" TIMESTAMPTZ(3),
    "resolution" VARCHAR(2000),

    CONSTRAINT "anomalies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."interventions" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "anomaly_id" UUID,
    "type" "materiel"."intervention_type" NOT NULL,
    "performed_on" DATE NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "technician_id" VARCHAR(40),
    "provider" VARCHAR(150),
    "author_id" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "interventions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."maintenance_plans" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "planned_on" DATE NOT NULL,
    "period_days" INTEGER NOT NULL,
    "reminder_days" INTEGER NOT NULL DEFAULT 7,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "maintenance_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."maintenance_completions" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "planned_on" DATE NOT NULL,
    "completed_on" DATE NOT NULL,
    "author_id" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_completions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."notifications" (
    "id" UUID NOT NULL,
    "recipient_id" VARCHAR(40) NOT NULL,
    "type" "materiel"."notification_type" NOT NULL,
    "subject" VARCHAR(250) NOT NULL,
    "status" VARCHAR(30),
    "target_id" UUID NOT NULL,
    "dedupe_key" VARCHAR(200),
    "read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."journal_entries" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_id" VARCHAR(40) NOT NULL,
    "action" VARCHAR(60) NOT NULL,
    "object" VARCHAR(250),
    "outcome" "materiel"."journal_outcome" NOT NULL DEFAULT 'success',
    "detail" JSONB,

    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materiel"."backup_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "file_name" VARCHAR(200) NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "sha256" CHAR(64) NOT NULL,

    CONSTRAINT "backup_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "members_role_active_idx" ON "materiel"."members"("role", "active");

-- CreateIndex
CREATE UNIQUE INDEX "reference_values_kind_label_key_key" ON "materiel"."reference_values"("kind", "label_key");

-- CreateIndex
CREATE UNIQUE INDEX "equipment_reference_key_key" ON "materiel"."equipment"("reference_key");

-- CreateIndex
CREATE INDEX "equipment_category_id_idx" ON "materiel"."equipment"("category_id");

-- CreateIndex
CREATE INDEX "equipment_location_id_idx" ON "materiel"."equipment"("location_id");

-- CreateIndex
CREATE INDEX "equipment_state_idx" ON "materiel"."equipment"("state");

-- CreateIndex
CREATE INDEX "equipment_current_user_id_idx" ON "materiel"."equipment"("current_user_id");

-- CreateIndex
CREATE INDEX "equipment_movements_equipment_id_created_at_idx" ON "materiel"."equipment_movements"("equipment_id", "created_at");

-- CreateIndex
CREATE INDEX "components_type_id_idx" ON "materiel"."components"("type_id");

-- CreateIndex
CREATE INDEX "components_storage_id_idx" ON "materiel"."components"("storage_id");

-- CreateIndex
CREATE INDEX "stock_movements_component_id_created_at_idx" ON "materiel"."stock_movements"("component_id", "created_at");

-- CreateIndex
CREATE INDEX "loans_borrower_id_closed_at_idx" ON "materiel"."loans"("borrower_id", "closed_at");

-- CreateIndex
CREATE INDEX "loans_component_id_idx" ON "materiel"."loans"("component_id");

-- CreateIndex
CREATE INDEX "loan_returns_loan_id_idx" ON "materiel"."loan_returns"("loan_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_alerts_open_key_key" ON "materiel"."stock_alerts"("open_key");

-- CreateIndex
CREATE INDEX "stock_alerts_component_id_idx" ON "materiel"."stock_alerts"("component_id");

-- CreateIndex
CREATE INDEX "requests_requester_id_created_at_idx" ON "materiel"."requests"("requester_id", "created_at");

-- CreateIndex
CREATE INDEX "requests_status_created_at_idx" ON "materiel"."requests"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "request_events_request_id_status_key" ON "materiel"."request_events"("request_id", "status");

-- CreateIndex
CREATE INDEX "request_integrations_request_id_idx" ON "materiel"."request_integrations"("request_id");

-- CreateIndex
CREATE INDEX "anomalies_equipment_id_status_idx" ON "materiel"."anomalies"("equipment_id", "status");

-- CreateIndex
CREATE INDEX "anomalies_reporter_id_idx" ON "materiel"."anomalies"("reporter_id");

-- CreateIndex
CREATE INDEX "anomalies_status_created_at_idx" ON "materiel"."anomalies"("status", "created_at");

-- CreateIndex
CREATE INDEX "interventions_equipment_id_performed_on_idx" ON "materiel"."interventions"("equipment_id", "performed_on");

-- CreateIndex
CREATE INDEX "maintenance_plans_active_planned_on_idx" ON "materiel"."maintenance_plans"("active", "planned_on");

-- CreateIndex
CREATE INDEX "maintenance_plans_equipment_id_idx" ON "materiel"."maintenance_plans"("equipment_id");

-- CreateIndex
CREATE INDEX "maintenance_completions_plan_id_created_at_idx" ON "materiel"."maintenance_completions"("plan_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_dedupe_key_key" ON "materiel"."notifications"("dedupe_key");

-- CreateIndex
CREATE INDEX "notifications_recipient_id_read_at_created_at_idx" ON "materiel"."notifications"("recipient_id", "read_at", "created_at");

-- CreateIndex
CREATE INDEX "journal_entries_created_at_idx" ON "materiel"."journal_entries"("created_at");

-- CreateIndex
CREATE INDEX "journal_entries_actor_id_created_at_idx" ON "materiel"."journal_entries"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "journal_entries_action_created_at_idx" ON "materiel"."journal_entries"("action", "created_at");

-- CreateIndex
CREATE INDEX "backup_runs_created_at_idx" ON "materiel"."backup_runs"("created_at");

-- AddForeignKey
ALTER TABLE "materiel"."equipment" ADD CONSTRAINT "equipment_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "materiel"."reference_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."equipment" ADD CONSTRAINT "equipment_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "materiel"."reference_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."equipment" ADD CONSTRAINT "equipment_current_user_id_fkey" FOREIGN KEY ("current_user_id") REFERENCES "materiel"."members"("person_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."equipment_movements" ADD CONSTRAINT "equipment_movements_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "materiel"."equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."equipment_movements" ADD CONSTRAINT "equipment_movements_from_location_id_fkey" FOREIGN KEY ("from_location_id") REFERENCES "materiel"."reference_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."equipment_movements" ADD CONSTRAINT "equipment_movements_to_location_id_fkey" FOREIGN KEY ("to_location_id") REFERENCES "materiel"."reference_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."components" ADD CONSTRAINT "components_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "materiel"."reference_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."components" ADD CONSTRAINT "components_storage_id_fkey" FOREIGN KEY ("storage_id") REFERENCES "materiel"."reference_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."stock_movements" ADD CONSTRAINT "stock_movements_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "materiel"."components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."loans" ADD CONSTRAINT "loans_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "materiel"."components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."loan_returns" ADD CONSTRAINT "loan_returns_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "materiel"."loans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."stock_alerts" ADD CONSTRAINT "stock_alerts_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "materiel"."components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."request_events" ADD CONSTRAINT "request_events_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "materiel"."requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."request_integrations" ADD CONSTRAINT "request_integrations_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "materiel"."requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."request_integrations" ADD CONSTRAINT "request_integrations_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "materiel"."equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."request_integrations" ADD CONSTRAINT "request_integrations_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "materiel"."components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."anomalies" ADD CONSTRAINT "anomalies_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "materiel"."equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."interventions" ADD CONSTRAINT "interventions_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "materiel"."equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."interventions" ADD CONSTRAINT "interventions_anomaly_id_fkey" FOREIGN KEY ("anomaly_id") REFERENCES "materiel"."anomalies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."maintenance_plans" ADD CONSTRAINT "maintenance_plans_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "materiel"."equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "materiel"."maintenance_completions" ADD CONSTRAINT "maintenance_completions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "materiel"."maintenance_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------
-- Règles que Prisma ne sait pas décrire : bornes, cohérence, tables en ajout seul.
-- ---------------------------------------------------------------------------------------------

-- Un matériel réformé n'a pas d'utilisateur ; un matériel affecté n'est jamais « disponible ».
ALTER TABLE "materiel"."equipment"
  ADD CONSTRAINT "equipment_user_state_check"
  CHECK ("current_user_id" IS NULL OR "state" NOT IN ('available', 'retired'));

ALTER TABLE "materiel"."components"
  ADD CONSTRAINT "components_quantity_check" CHECK ("quantity" >= 0),
  ADD CONSTRAINT "components_threshold_check" CHECK ("threshold" >= 0);

ALTER TABLE "materiel"."stock_movements"
  ADD CONSTRAINT "stock_movements_quantity_after_check" CHECK ("quantity_after" >= 0);

ALTER TABLE "materiel"."loans"
  ADD CONSTRAINT "loans_quantity_check" CHECK ("quantity" >= 1),
  ADD CONSTRAINT "loans_returned_check" CHECK ("returned_quantity" BETWEEN 0 AND "quantity"),
  ADD CONSTRAINT "loans_closed_check" CHECK (("closed_at" IS NOT NULL) = ("returned_quantity" = "quantity"));

ALTER TABLE "materiel"."loan_returns"
  ADD CONSTRAINT "loan_returns_quantity_check" CHECK ("quantity" >= 1);

ALTER TABLE "materiel"."stock_alerts"
  ADD CONSTRAINT "stock_alerts_open_check"
  CHECK (("closed_at" IS NULL AND "open_key" = "component_id") OR ("closed_at" IS NOT NULL AND "open_key" IS NULL));

ALTER TABLE "materiel"."requests"
  ADD CONSTRAINT "requests_quantity_check" CHECK ("quantity" >= 1),
  ADD CONSTRAINT "requests_integrated_check" CHECK ("integrated_quantity" BETWEEN 0 AND "quantity"),
  ADD CONSTRAINT "requests_integrated_status_check" CHECK ("integrated_quantity" = 0 OR "status" = 'delivered'),
  ADD CONSTRAINT "requests_refusal_reason_check"
  CHECK ("status" <> 'refused' OR length(btrim(coalesce("decision_reason", ''))) > 0);

ALTER TABLE "materiel"."request_integrations"
  ADD CONSTRAINT "request_integrations_quantity_check" CHECK ("quantity" >= 1),
  ADD CONSTRAINT "request_integrations_target_check"
  CHECK (num_nonnulls("equipment_id", "component_id") = 1);

ALTER TABLE "materiel"."interventions"
  ADD CONSTRAINT "interventions_technician_check"
  CHECK (num_nonnulls("technician_id", "provider") = 1);

ALTER TABLE "materiel"."maintenance_plans"
  ADD CONSTRAINT "maintenance_plans_period_check" CHECK ("period_days" >= 1),
  ADD CONSTRAINT "maintenance_plans_reminder_check" CHECK ("reminder_days" >= 0);

-- Historiques, journal et sauvegardes : ajout seul, y compris pour une requête SQL directe.
CREATE FUNCTION "materiel"."refuse_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La table % est en ajout seul : ni modification ni suppression.', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;

DO $$
DECLARE
  append_only text;
BEGIN
  FOREACH append_only IN ARRAY ARRAY[
    'equipment_movements', 'stock_movements', 'loan_returns', 'request_events',
    'request_integrations', 'maintenance_completions', 'journal_entries', 'backup_runs'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON materiel.%I
         FOR EACH STATEMENT EXECUTE FUNCTION materiel.refuse_change()', append_only);
  END LOOP;
END;
$$;
