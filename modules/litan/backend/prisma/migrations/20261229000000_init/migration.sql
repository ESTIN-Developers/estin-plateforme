-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "litan";

-- CreateEnum
CREATE TYPE "litan"."LitanRole" AS ENUM ('ADMIN', 'TEAM_LEAD', 'MEMBER', 'ASSOCIATE', 'GUEST');

-- CreateEnum
CREATE TYPE "litan"."EquipmentStatus" AS ENUM ('AVAILABLE', 'LOANED', 'ASSIGNED', 'MAINTENANCE', 'BROKEN', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "litan"."MovementType" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "litan"."MovementReason" AS ENUM ('LOAN', 'RETURN', 'DISPOSAL', 'RECEIPT', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "litan"."ReturnCondition" AS ENUM ('GOOD', 'BROKEN');

-- CreateEnum
CREATE TYPE "litan"."LoanStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'RETURNED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "litan"."InterventionType" AS ENUM ('CORRECTIVE', 'PREVENTIVE');

-- CreateEnum
CREATE TYPE "litan"."InterventionStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "litan"."RequestType" AS ENUM ('NEW_EQUIPMENT', 'REPLENISHMENT');

-- CreateEnum
CREATE TYPE "litan"."RequestStatus" AS ENUM ('PENDING', 'APPROVED', 'IN_PROGRESS', 'DELIVERED', 'REJECTED');

-- CreateTable
CREATE TABLE "litan"."teams" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "department_id" VARCHAR(40),
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "litan"."lab_members" (
    "person_id" VARCHAR(40) NOT NULL,
    "role" "litan"."LitanRole" NOT NULL DEFAULT 'MEMBER',
    "team_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_members_pkey" PRIMARY KEY ("person_id")
);

-- CreateTable
CREATE TABLE "litan"."categories" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "litan"."locations" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "room_id" VARCHAR(40),
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "litan"."suppliers" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contact" TEXT,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "litan"."equipments" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "supplier_id" TEXT,
    "location_id" TEXT,
    "acquisition_date" TIMESTAMP(3),
    "status" "litan"."EquipmentStatus" NOT NULL DEFAULT 'AVAILABLE',
    "current_person_id" VARCHAR(40),
    "assigned_team_id" TEXT,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "equipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "litan"."components" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "min_threshold" INTEGER NOT NULL DEFAULT 0,
    "location_id" TEXT,
    "entry_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "exit_date" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "litan"."stock_movements" (
    "id" TEXT NOT NULL,
    "component_id" TEXT NOT NULL,
    "type" "litan"."MovementType" NOT NULL,
    "reason" "litan"."MovementReason" NOT NULL DEFAULT 'ADJUSTMENT',
    "quantity" INTEGER NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_person_id" VARCHAR(40) NOT NULL,
    "note" TEXT,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "litan"."loans" (
    "id" TEXT NOT NULL,
    "equipment_id" TEXT NOT NULL,
    "requester_person_id" VARCHAR(40) NOT NULL,
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "status" "litan"."LoanStatus" NOT NULL DEFAULT 'PENDING',
    "reject_reason" TEXT,
    "validated_by_person_id" VARCHAR(40),
    "validated_at" TIMESTAMP(3),
    "returned_at" TIMESTAMP(3),
    "return_condition" "litan"."ReturnCondition",
    "overdue_reminder_sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "loans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "litan"."interventions" (
    "id" TEXT NOT NULL,
    "equipment_id" TEXT NOT NULL,
    "type" "litan"."InterventionType" NOT NULL,
    "status" "litan"."InterventionStatus" NOT NULL DEFAULT 'OPEN',
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "technician" TEXT,
    "cost" DECIMAL(10,2),
    "result" TEXT,
    "description" TEXT,
    "photo_url" TEXT,
    "reported_by_person_id" VARCHAR(40),
    "closed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "interventions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "litan"."maintenance_plans" (
    "id" TEXT NOT NULL,
    "equipment_id" TEXT NOT NULL,
    "interval_months" INTEGER NOT NULL,
    "last_done_at" TIMESTAMP(3),
    "next_due_at" TIMESTAMP(3) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "maintenance_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "litan"."requests" (
    "id" TEXT NOT NULL,
    "requester_person_id" VARCHAR(40) NOT NULL,
    "type" "litan"."RequestType" NOT NULL,
    "item_label" TEXT NOT NULL,
    "component_id" TEXT,
    "justification" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" "litan"."RequestStatus" NOT NULL DEFAULT 'PENDING',
    "status_history" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "litan"."audit_logs" (
    "id" TEXT NOT NULL,
    "actor_person_id" VARCHAR(40),
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "payload" JSONB,
    "ip" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "teams_name_key" ON "litan"."teams"("name");
CREATE INDEX "lab_members_team_id_idx" ON "litan"."lab_members"("team_id");
CREATE UNIQUE INDEX "categories_name_key" ON "litan"."categories"("name");
CREATE UNIQUE INDEX "locations_name_key" ON "litan"."locations"("name");
CREATE UNIQUE INDEX "locations_room_id_key" ON "litan"."locations"("room_id");
CREATE UNIQUE INDEX "suppliers_name_key" ON "litan"."suppliers"("name");
CREATE UNIQUE INDEX "equipments_reference_key" ON "litan"."equipments"("reference");
CREATE INDEX "equipments_category_id_idx" ON "litan"."equipments"("category_id");
CREATE INDEX "equipments_status_idx" ON "litan"."equipments"("status");
CREATE INDEX "equipments_designation_idx" ON "litan"."equipments"("designation");
CREATE INDEX "equipments_current_person_id_idx" ON "litan"."equipments"("current_person_id");
CREATE INDEX "components_name_idx" ON "litan"."components"("name");
CREATE INDEX "stock_movements_component_id_date_idx" ON "litan"."stock_movements"("component_id", "date");
CREATE INDEX "loans_equipment_id_status_start_date_end_date_idx" ON "litan"."loans"("equipment_id", "status", "start_date", "end_date");
CREATE INDEX "loans_requester_person_id_idx" ON "litan"."loans"("requester_person_id");
CREATE INDEX "interventions_equipment_id_status_idx" ON "litan"."interventions"("equipment_id", "status");
CREATE INDEX "maintenance_plans_next_due_at_is_active_idx" ON "litan"."maintenance_plans"("next_due_at", "is_active");
CREATE INDEX "requests_requester_person_id_status_idx" ON "litan"."requests"("requester_person_id", "status");
CREATE INDEX "audit_logs_actor_person_id_created_at_idx" ON "litan"."audit_logs"("actor_person_id", "created_at");
CREATE INDEX "audit_logs_action_created_at_idx" ON "litan"."audit_logs"("action", "created_at");
CREATE INDEX "audit_logs_entity_type_entity_id_created_at_idx" ON "litan"."audit_logs"("entity_type", "entity_id", "created_at");

-- AddForeignKey
ALTER TABLE "litan"."lab_members" ADD CONSTRAINT "lab_members_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "litan"."teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "litan"."equipments" ADD CONSTRAINT "equipments_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "litan"."categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "litan"."equipments" ADD CONSTRAINT "equipments_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "litan"."suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "litan"."equipments" ADD CONSTRAINT "equipments_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "litan"."locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "litan"."equipments" ADD CONSTRAINT "equipments_assigned_team_id_fkey" FOREIGN KEY ("assigned_team_id") REFERENCES "litan"."teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "litan"."components" ADD CONSTRAINT "components_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "litan"."locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "litan"."stock_movements" ADD CONSTRAINT "stock_movements_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "litan"."components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "litan"."loans" ADD CONSTRAINT "loans_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "litan"."equipments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "litan"."interventions" ADD CONSTRAINT "interventions_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "litan"."equipments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "litan"."maintenance_plans" ADD CONSTRAINT "maintenance_plans_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "litan"."equipments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "litan"."requests" ADD CONSTRAINT "requests_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "litan"."components"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Journal en ajout seul : interdit UPDATE et DELETE sur litan.audit_logs.
CREATE OR REPLACE FUNCTION "litan"."prevent_audit_log_mutation"()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Le journal d''audit LITAN est en ajout seul.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "audit_logs_append_only"
BEFORE UPDATE OR DELETE ON "litan"."audit_logs"
FOR EACH ROW EXECUTE FUNCTION "litan"."prevent_audit_log_mutation"();
