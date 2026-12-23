-- Stockage de fichiers du noyau (Sprint 3, P2).
-- Migration additive : métadonnées uniquement, le contenu est stocké hors dépôt.

CREATE SEQUENCE "core_data"."file_id_seq" AS INTEGER START WITH 1;

CREATE TABLE "core_data"."files" (
    "id" VARCHAR(40) NOT NULL,
    "owner_id" VARCHAR(40) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(120) NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "files_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "files_owner_id_idx" ON "core_data"."files"("owner_id");
CREATE INDEX "files_created_at_idx" ON "core_data"."files"("created_at");

SELECT setval('core_data.file_id_seq', 1, false);
