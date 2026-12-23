-- Notifications in-app, fichiers et file d'attente d'e-mails (lot 3, ADR-0010).
-- Migration additive : aucune table ni colonne existante n'est modifiée.

-- CreateSequence
CREATE SEQUENCE "core_data"."notification_id_seq" AS INTEGER START WITH 1;

-- CreateSequence
CREATE SEQUENCE "core_data"."file_id_seq" AS INTEGER START WITH 1;

-- CreateSequence
CREATE SEQUENCE "core_data"."email_outbox_id_seq" AS INTEGER START WITH 1;

-- CreateTable
CREATE TABLE "core_data"."notifications" (
    "id" VARCHAR(40) NOT NULL,
    "recipient_id" VARCHAR(40) NOT NULL,
    "sender_id" VARCHAR(40) NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "body" VARCHAR(4000) NOT NULL,
    "metadata" JSONB,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notifications_recipient_id_read_at_idx" ON "core_data"."notifications"("recipient_id", "read_at");

-- CreateTable
CREATE TABLE "core_data"."files" (
    "id" VARCHAR(40) NOT NULL,
    "owner_id" VARCHAR(40) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(255) NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "storage_key" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "files_owner_id_idx" ON "core_data"."files"("owner_id");

-- CreateTable
CREATE TABLE "core_data"."email_outbox" (
    "id" VARCHAR(40) NOT NULL,
    "recipient_id" VARCHAR(40) NOT NULL,
    "subject" VARCHAR(200) NOT NULL,
    "body" VARCHAR(4000) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMP(3),

    CONSTRAINT "email_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "email_outbox_status_idx" ON "core_data"."email_outbox"("status");
