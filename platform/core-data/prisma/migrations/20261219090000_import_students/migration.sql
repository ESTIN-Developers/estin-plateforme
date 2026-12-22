-- Import CSV des étudiants (Lot 2, P2) : journal d'import + index de performance.

CREATE TYPE "core_data"."import_status" AS ENUM ('validated', 'completed', 'failed');
CREATE TYPE "core_data"."import_mode" AS ENUM ('partial', 'atomic');

CREATE TABLE "core_data"."import_jobs" (
    "id" VARCHAR(40) NOT NULL,
    "kind" VARCHAR(30) NOT NULL,
    "file_name" TEXT,
    "dry_run" BOOLEAN NOT NULL,
    "mode" "core_data"."import_mode" NOT NULL,
    "status" "core_data"."import_status" NOT NULL,
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "created_rows" INTEGER NOT NULL DEFAULT 0,
    "updated_rows" INTEGER NOT NULL DEFAULT 0,
    "skipped_rows" INTEGER NOT NULL DEFAULT 0,
    "error_count" INTEGER NOT NULL DEFAULT 0,
    "errors" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "requested_by" VARCHAR(40),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "import_jobs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "import_jobs_created_at_idx" ON "core_data"."import_jobs"("created_at");

-- Index de performance (Lot 2 J6). Additifs, sans impact sur les données.
CREATE INDEX "students_entry_year_idx" ON "core_data"."students"("entry_year");
CREATE INDEX "enrollments_academic_year_id_status_idx" ON "core_data"."enrollments"("academic_year_id", "status");
CREATE INDEX "teachers_active_idx" ON "core_data"."teachers"("active");
CREATE INDEX "rooms_active_idx" ON "core_data"."rooms"("active");

-- Séquence d'identifiants des jobs d'import (imp-NNNN). Réalignée au max existant.
CREATE SEQUENCE "core_data"."import_job_id_seq" AS INTEGER START WITH 1;
SELECT
  setval(
    'core_data.import_job_id_seq',
    COALESCE(
      (
        SELECT MAX(SUBSTRING("id" FROM 5)::INTEGER)
        FROM "core_data"."import_jobs"
        WHERE "id" ~ '^imp-[0-9]{4}$'
      ),
      0
    ) + 1,
    false
  );
