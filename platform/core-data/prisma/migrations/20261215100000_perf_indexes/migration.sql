-- Index de performance additifs (lot 2, J6).
-- Aucune colonne ni contrainte existante n'est modifiée.

-- CreateIndex
CREATE INDEX "students_entry_year_idx" ON "core_data"."students"("entry_year");

-- CreateIndex
CREATE INDEX "enrollments_academic_year_id_status_idx" ON "core_data"."enrollments"("academic_year_id", "status");

-- CreateIndex
CREATE INDEX "teachers_active_idx" ON "core_data"."teachers"("active");

-- CreateIndex
CREATE INDEX "rooms_active_idx" ON "core_data"."rooms"("active");
