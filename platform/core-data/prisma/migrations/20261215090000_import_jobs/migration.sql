-- Journal d'audit des imports CSV d'étudiants (ADR-0009).
-- Table additive : aucune table métier existante n'est modifiée.

-- CreateEnum
CREATE TYPE "core_data"."import_mode" AS ENUM ('partial', 'atomic');

-- CreateEnum
CREATE TYPE "core_data"."import_job_status" AS ENUM ('pending', 'completed', 'failed');

-- CreateSequence
CREATE SEQUENCE "core_data"."import_job_id_seq" AS INTEGER START WITH 1;

-- CreateTable
CREATE TABLE "core_data"."import_jobs" (
    "id" VARCHAR(40) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "dry_run" BOOLEAN NOT NULL,
    "mode" "core_data"."import_mode" NOT NULL,
    "status" "core_data"."import_job_status" NOT NULL,
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "created_rows" INTEGER NOT NULL DEFAULT 0,
    "updated_rows" INTEGER NOT NULL DEFAULT 0,
    "skipped_rows" INTEGER NOT NULL DEFAULT 0,
    "error_count" INTEGER NOT NULL DEFAULT 0,
    "errors" JSONB NOT NULL DEFAULT '[]',
    "requested_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "import_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "import_jobs_created_at_idx" ON "core_data"."import_jobs"("created_at");
