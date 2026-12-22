-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "core_data";

-- CreateEnum
CREATE TYPE "core_data"."level" AS ENUM ('1CP', '2CP', '1CS', '2CS', '3CS');

-- CreateEnum
CREATE TYPE "core_data"."cycle" AS ENUM ('preparatory', 'higher');

-- CreateEnum
CREATE TYPE "core_data"."student_status" AS ENUM ('enrolled', 'suspended', 'withdrawn', 'graduated');

-- CreateEnum
CREATE TYPE "core_data"."sex" AS ENUM ('F', 'M');

-- CreateEnum
CREATE TYPE "core_data"."grade" AS ENUM ('PR', 'MCA', 'MCB', 'MAA', 'MAB');

-- CreateEnum
CREATE TYPE "core_data"."teacher_title" AS ENUM ('Pr', 'Dr', 'M.', 'Mme');

-- CreateEnum
CREATE TYPE "core_data"."employment_status" AS ENUM ('permanent', 'adjunct');

-- CreateEnum
CREATE TYPE "core_data"."academic_year_status" AS ENUM ('planned', 'current', 'closed');

-- CreateEnum
CREATE TYPE "core_data"."room_type" AS ENUM ('lecture_hall', 'classroom', 'computer_lab', 'research_lab', 'meeting_room');

-- CreateEnum
CREATE TYPE "core_data"."equipment" AS ENUM ('projector', 'interactive_board', 'computers', 'sound_system', 'video_conference', 'air_conditioning', 'isolated_network', 'gpu_servers');

-- CreateTable
CREATE TABLE "core_data"."academic_years" (
    "id" VARCHAR(40) NOT NULL,
    "label" VARCHAR(20) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "status" "core_data"."academic_year_status" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "academic_years_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "core_data"."semesters" (
    "academic_year_id" VARCHAR(40) NOT NULL,
    "number" SMALLINT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,

    CONSTRAINT "semesters_pkey" PRIMARY KEY ("academic_year_id","number")
);

-- CreateTable
CREATE TABLE "core_data"."departments" (
    "id" VARCHAR(40) NOT NULL,
    "code" VARCHAR(10) NOT NULL,
    "name" TEXT NOT NULL,
    "head_teacher_id" VARCHAR(40),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "core_data"."cohorts" (
    "id" VARCHAR(40) NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "label" TEXT NOT NULL,
    "level" "core_data"."level" NOT NULL,
    "cycle" "core_data"."cycle" NOT NULL,
    "department_id" VARCHAR(40) NOT NULL,
    "academic_year_id" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cohorts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "core_data"."groups" (
    "id" VARCHAR(40) NOT NULL,
    "code" VARCHAR(10) NOT NULL,
    "label" TEXT NOT NULL,
    "cohort_id" VARCHAR(40) NOT NULL,

    CONSTRAINT "groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "core_data"."students" (
    "id" VARCHAR(40) NOT NULL,
    "registration_number" VARCHAR(20) NOT NULL,
    "last_name" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name_ar" TEXT,
    "first_name_ar" TEXT,
    "sex" "core_data"."sex" NOT NULL,
    "birth_date" DATE NOT NULL,
    "birth_place" TEXT NOT NULL,
    "institutional_email" TEXT NOT NULL,
    "entry_year" SMALLINT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "students_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "core_data"."enrollments" (
    "student_id" VARCHAR(40) NOT NULL,
    "academic_year_id" VARCHAR(40) NOT NULL,
    "cohort_id" VARCHAR(40) NOT NULL,
    "group_id" VARCHAR(40) NOT NULL,
    "status" "core_data"."student_status" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "enrollments_pkey" PRIMARY KEY ("student_id","academic_year_id")
);

-- CreateTable
CREATE TABLE "core_data"."teachers" (
    "id" VARCHAR(40) NOT NULL,
    "staff_number" VARCHAR(20) NOT NULL,
    "title" "core_data"."teacher_title" NOT NULL,
    "last_name" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name_ar" TEXT,
    "first_name_ar" TEXT,
    "sex" "core_data"."sex" NOT NULL,
    "institutional_email" TEXT NOT NULL,
    "department_id" VARCHAR(40) NOT NULL,
    "grade" "core_data"."grade" NOT NULL,
    "employment_status" "core_data"."employment_status" NOT NULL,
    "domains" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "teachers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "core_data"."rooms" (
    "id" VARCHAR(40) NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "label" TEXT NOT NULL,
    "building" VARCHAR(50) NOT NULL,
    "floor" SMALLINT NOT NULL,
    "type" "core_data"."room_type" NOT NULL,
    "capacity" INTEGER NOT NULL,
    "exam_capacity" INTEGER NOT NULL,
    "equipment" "core_data"."equipment"[],
    "accessible" BOOLEAN NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "academic_years_label_key" ON "core_data"."academic_years"("label");

-- CreateIndex
CREATE UNIQUE INDEX "departments_code_key" ON "core_data"."departments"("code");

-- CreateIndex
CREATE UNIQUE INDEX "departments_head_teacher_id_key" ON "core_data"."departments"("head_teacher_id");

-- CreateIndex
CREATE INDEX "cohorts_department_id_idx" ON "core_data"."cohorts"("department_id");

-- CreateIndex
CREATE UNIQUE INDEX "cohorts_academic_year_id_department_id_level_key" ON "core_data"."cohorts"("academic_year_id", "department_id", "level");

-- CreateIndex
CREATE UNIQUE INDEX "groups_cohort_id_code_key" ON "core_data"."groups"("cohort_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "students_registration_number_key" ON "core_data"."students"("registration_number");

-- CreateIndex
CREATE UNIQUE INDEX "students_institutional_email_key" ON "core_data"."students"("institutional_email");

-- CreateIndex
CREATE INDEX "students_last_name_first_name_idx" ON "core_data"."students"("last_name", "first_name");

-- CreateIndex
CREATE INDEX "enrollments_cohort_id_idx" ON "core_data"."enrollments"("cohort_id");

-- CreateIndex
CREATE INDEX "enrollments_group_id_idx" ON "core_data"."enrollments"("group_id");

-- CreateIndex
CREATE UNIQUE INDEX "teachers_staff_number_key" ON "core_data"."teachers"("staff_number");

-- CreateIndex
CREATE UNIQUE INDEX "teachers_institutional_email_key" ON "core_data"."teachers"("institutional_email");

-- CreateIndex
CREATE INDEX "teachers_department_id_idx" ON "core_data"."teachers"("department_id");

-- CreateIndex
CREATE INDEX "teachers_last_name_first_name_idx" ON "core_data"."teachers"("last_name", "first_name");

-- CreateIndex
CREATE UNIQUE INDEX "rooms_code_key" ON "core_data"."rooms"("code");

-- CreateIndex
CREATE INDEX "rooms_type_idx" ON "core_data"."rooms"("type");

-- AddForeignKey
ALTER TABLE "core_data"."semesters" ADD CONSTRAINT "semesters_academic_year_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "core_data"."academic_years"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_data"."departments" ADD CONSTRAINT "departments_head_teacher_id_fkey" FOREIGN KEY ("head_teacher_id") REFERENCES "core_data"."teachers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_data"."cohorts" ADD CONSTRAINT "cohorts_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "core_data"."departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_data"."cohorts" ADD CONSTRAINT "cohorts_academic_year_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "core_data"."academic_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_data"."groups" ADD CONSTRAINT "groups_cohort_id_fkey" FOREIGN KEY ("cohort_id") REFERENCES "core_data"."cohorts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_data"."enrollments" ADD CONSTRAINT "enrollments_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "core_data"."students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_data"."enrollments" ADD CONSTRAINT "enrollments_academic_year_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "core_data"."academic_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_data"."enrollments" ADD CONSTRAINT "enrollments_cohort_id_fkey" FOREIGN KEY ("cohort_id") REFERENCES "core_data"."cohorts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_data"."enrollments" ADD CONSTRAINT "enrollments_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "core_data"."groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_data"."teachers" ADD CONSTRAINT "teachers_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "core_data"."departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
