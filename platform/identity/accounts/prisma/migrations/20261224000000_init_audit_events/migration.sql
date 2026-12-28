-- Journal d'audit des comptes (A1-06, P1) : schéma dédié `identity_audit`.
-- Table append-only lue par GET /api/v1/identity/audit-events (rôle `administration`).
-- Aucune clé étrangère (les personnes relèvent de P2, les comptes de Keycloak) et
-- aucun secret : `changes` ne contient que des diffs avant → après en liste blanche.

CREATE SCHEMA IF NOT EXISTS "identity_audit";

CREATE TABLE "identity_audit"."audit_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "action" VARCHAR(40) NOT NULL,
    "actor" VARCHAR(40) NOT NULL,
    "target" VARCHAR(40) NOT NULL,
    "changes" JSONB NOT NULL,
    "request_id" TEXT,
    "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "audit_events_occurred_at_idx" ON "identity_audit"."audit_events"("occurred_at" DESC);
CREATE INDEX "audit_events_actor_occurred_at_idx" ON "identity_audit"."audit_events"("actor", "occurred_at" DESC);
CREATE INDEX "audit_events_target_occurred_at_idx" ON "identity_audit"."audit_events"("target", "occurred_at" DESC);
CREATE INDEX "audit_events_action_occurred_at_idx" ON "identity_audit"."audit_events"("action", "occurred_at" DESC);
