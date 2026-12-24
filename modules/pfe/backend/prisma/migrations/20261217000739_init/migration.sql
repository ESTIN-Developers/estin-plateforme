-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "pfe";

-- CreateEnum
CREATE TYPE "pfe"."statut_sujet" AS ENUM ('BROUILLON', 'SOUMIS', 'EN_VERIFICATION', 'A_MODIFIER', 'VALIDE', 'REFUSE', 'CLOTURE');

-- CreateEnum
CREATE TYPE "pfe"."statut_candidature" AS ENUM ('EN_ATTENTE', 'ACCEPTEE', 'REFUSEE', 'RETIREE');

-- CreateEnum
CREATE TYPE "pfe"."type_document" AS ENUM ('AUTORISATION', 'MEMOIRE', 'PLAGIAT', 'RAPPORT_SOUTENANCE');

-- CreateEnum
CREATE TYPE "pfe"."statut_soutenance" AS ENUM ('PROGRAMMEE', 'RAPPORT_DEPOSE');

-- CreateEnum
CREATE TYPE "pfe"."decision_jury" AS ENUM ('ADMIS', 'ADMIS_AVEC_CORRECTIONS', 'AJOURNE');

-- CreateEnum
CREATE TYPE "pfe"."role_jury" AS ENUM ('PRESIDENT', 'EXAMINATEUR', 'ENCADRANT');

-- CreateEnum
CREATE TYPE "pfe"."categorie_journal" AS ENUM ('SUJET', 'AFFECTATION', 'DOCUMENT', 'SOUTENANCE', 'ACCES', 'COMPTE', 'PARAMETRE');

-- CreateTable
CREATE TABLE "pfe"."campagnes" (
    "id" SERIAL NOT NULL,
    "annee" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "fin_propositions" DATE NOT NULL,
    "publication_sujets" DATE NOT NULL,
    "ouverture_candidatures" DATE NOT NULL,
    "cloture_candidatures" DATE NOT NULL,
    "max_candidatures" INTEGER NOT NULL DEFAULT 3,
    "min_sujets_par_enseignant" INTEGER NOT NULL DEFAULT 2,
    "max_sujets_par_enseignant" INTEGER NOT NULL DEFAULT 3,
    "max_etudiants_par_sujet" INTEGER NOT NULL DEFAULT 2,
    "duree_soutenance_min" INTEGER NOT NULL DEFAULT 60,
    "taille_max_memoire_mo" INTEGER NOT NULL DEFAULT 20,
    "taille_max_document_mo" INTEGER NOT NULL DEFAULT 10,
    "remplacement_autorise" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "campagnes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pfe"."plages_soutenance" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "debut" VARCHAR(5) NOT NULL,
    "fin" VARCHAR(5) NOT NULL,

    CONSTRAINT "plages_soutenance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pfe"."sujets" (
    "id" SERIAL NOT NULL,
    "ref" TEXT NOT NULL,
    "campagne_id" INTEGER NOT NULL,
    "teacher_id" VARCHAR(40) NOT NULL,
    "titre" VARCHAR(120) NOT NULL,
    "domaine" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "problematique" TEXT NOT NULL,
    "objectifs" TEXT[],
    "technologies" TEXT[],
    "competences" TEXT NOT NULL,
    "conditions" TEXT,
    "capacite" INTEGER NOT NULL,
    "statut" "pfe"."statut_sujet" NOT NULL DEFAULT 'BROUILLON',
    "recherche" TEXT NOT NULL DEFAULT '',
    "soumis_le" TIMESTAMPTZ(3),
    "decide_le" TIMESTAMPTZ(3),
    "motif_refus" TEXT,
    "remarque" TEXT,
    "modifier_avant" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sujets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pfe"."candidatures" (
    "id" SERIAL NOT NULL,
    "sujet_id" INTEGER NOT NULL,
    "student_id" VARCHAR(40) NOT NULL,
    "promotion_id" VARCHAR(40),
    "message" VARCHAR(800),
    "statut" "pfe"."statut_candidature" NOT NULL DEFAULT 'EN_ATTENTE',
    "motif" TEXT,
    "envoyee_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidee_le" TIMESTAMPTZ(3),

    CONSTRAINT "candidatures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pfe"."affectations" (
    "id" SERIAL NOT NULL,
    "student_id" VARCHAR(40) NOT NULL,
    "promotion_id" VARCHAR(40),
    "sujet_id" INTEGER NOT NULL,
    "candidature_id" INTEGER,
    "affecte_par_id" VARCHAR(40) NOT NULL,
    "affecte_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archive_le" TIMESTAMPTZ(3),

    CONSTRAINT "affectations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pfe"."documents" (
    "id" SERIAL NOT NULL,
    "affectation_id" INTEGER NOT NULL,
    "type" "pfe"."type_document" NOT NULL,
    "version" INTEGER NOT NULL,
    "nom_fichier" TEXT NOT NULL,
    "cle_stockage" TEXT NOT NULL,
    "taille" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "depose_par_id" VARCHAR(40) NOT NULL,
    "depose_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pfe"."soutenances" (
    "id" SERIAL NOT NULL,
    "ref" TEXT NOT NULL,
    "affectation_id" INTEGER NOT NULL,
    "room_id" VARCHAR(40) NOT NULL,
    "debut" TIMESTAMPTZ(3) NOT NULL,
    "fin" TIMESTAMPTZ(3) NOT NULL,
    "observations" TEXT,
    "statut" "pfe"."statut_soutenance" NOT NULL DEFAULT 'PROGRAMMEE',
    "decision" "pfe"."decision_jury",
    "note" DECIMAL(4,2),
    "programmee_par_id" VARCHAR(40) NOT NULL,
    "programmee_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "soutenances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pfe"."jury_membres" (
    "soutenance_id" INTEGER NOT NULL,
    "teacher_id" VARCHAR(40) NOT NULL,
    "role" "pfe"."role_jury" NOT NULL,

    CONSTRAINT "jury_membres_pkey" PRIMARY KEY ("soutenance_id","teacher_id")
);

-- CreateTable
CREATE TABLE "pfe"."jury_eligibilites" (
    "teacher_id" VARCHAR(40) NOT NULL,
    "autorise" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "jury_eligibilites_pkey" PRIMARY KEY ("teacher_id")
);

-- CreateTable
CREATE TABLE "pfe"."salles_disponibilite" (
    "room_id" VARCHAR(40) NOT NULL,
    "disponible" BOOLEAN NOT NULL DEFAULT true,
    "equipement" TEXT,
    "remarque" TEXT,

    CONSTRAINT "salles_disponibilite_pkey" PRIMARY KEY ("room_id")
);

-- CreateTable
CREATE TABLE "pfe"."reglages_notification" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "evenements" JSONB NOT NULL DEFAULT '{}',
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reglages_notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pfe"."notifications" (
    "id" SERIAL NOT NULL,
    "person_id" VARCHAR(40) NOT NULL,
    "evenement" VARCHAR(40) NOT NULL,
    "texte" TEXT NOT NULL,
    "lien" TEXT,
    "lue" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pfe"."journal" (
    "id" SERIAL NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "person_id" VARCHAR(40),
    "categorie" "pfe"."categorie_journal" NOT NULL,
    "action" TEXT NOT NULL,
    "objet" TEXT NOT NULL,
    "cote" TEXT,
    "detail" TEXT,

    CONSTRAINT "journal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "campagnes_annee_key" ON "pfe"."campagnes"("annee");

-- CreateIndex
CREATE UNIQUE INDEX "plages_soutenance_date_debut_key" ON "pfe"."plages_soutenance"("date", "debut");

-- CreateIndex
CREATE UNIQUE INDEX "sujets_ref_key" ON "pfe"."sujets"("ref");

-- CreateIndex
CREATE INDEX "sujets_campagne_id_statut_idx" ON "pfe"."sujets"("campagne_id", "statut");

-- CreateIndex
CREATE INDEX "sujets_teacher_id_idx" ON "pfe"."sujets"("teacher_id");

-- CreateIndex
CREATE INDEX "candidatures_student_id_statut_idx" ON "pfe"."candidatures"("student_id", "statut");

-- CreateIndex
CREATE INDEX "candidatures_sujet_id_statut_idx" ON "pfe"."candidatures"("sujet_id", "statut");

-- CreateIndex
CREATE INDEX "candidatures_promotion_id_idx" ON "pfe"."candidatures"("promotion_id");

-- CreateIndex
CREATE UNIQUE INDEX "candidatures_sujet_id_student_id_key" ON "pfe"."candidatures"("sujet_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "affectations_student_id_key" ON "pfe"."affectations"("student_id");

-- CreateIndex
CREATE UNIQUE INDEX "affectations_candidature_id_key" ON "pfe"."affectations"("candidature_id");

-- CreateIndex
CREATE INDEX "affectations_sujet_id_idx" ON "pfe"."affectations"("sujet_id");

-- CreateIndex
CREATE INDEX "affectations_promotion_id_idx" ON "pfe"."affectations"("promotion_id");

-- CreateIndex
CREATE UNIQUE INDEX "documents_cle_stockage_key" ON "pfe"."documents"("cle_stockage");

-- CreateIndex
CREATE UNIQUE INDEX "documents_affectation_id_type_version_key" ON "pfe"."documents"("affectation_id", "type", "version");

-- CreateIndex
CREATE UNIQUE INDEX "soutenances_ref_key" ON "pfe"."soutenances"("ref");

-- CreateIndex
CREATE UNIQUE INDEX "soutenances_affectation_id_key" ON "pfe"."soutenances"("affectation_id");

-- CreateIndex
CREATE INDEX "soutenances_room_id_debut_idx" ON "pfe"."soutenances"("room_id", "debut");

-- CreateIndex
CREATE INDEX "soutenances_debut_idx" ON "pfe"."soutenances"("debut");

-- CreateIndex
CREATE INDEX "jury_membres_teacher_id_idx" ON "pfe"."jury_membres"("teacher_id");

-- CreateIndex
CREATE UNIQUE INDEX "jury_membres_soutenance_id_role_key" ON "pfe"."jury_membres"("soutenance_id", "role");

-- CreateIndex
CREATE INDEX "notifications_person_id_lue_idx" ON "pfe"."notifications"("person_id", "lue");

-- CreateIndex
CREATE INDEX "notifications_person_id_created_at_idx" ON "pfe"."notifications"("person_id", "created_at");

-- CreateIndex
CREATE INDEX "journal_created_at_idx" ON "pfe"."journal"("created_at");

-- CreateIndex
CREATE INDEX "journal_categorie_created_at_idx" ON "pfe"."journal"("categorie", "created_at");

-- CreateIndex
CREATE INDEX "journal_cote_idx" ON "pfe"."journal"("cote");

-- AddForeignKey
ALTER TABLE "pfe"."sujets" ADD CONSTRAINT "sujets_campagne_id_fkey" FOREIGN KEY ("campagne_id") REFERENCES "pfe"."campagnes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pfe"."candidatures" ADD CONSTRAINT "candidatures_sujet_id_fkey" FOREIGN KEY ("sujet_id") REFERENCES "pfe"."sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pfe"."affectations" ADD CONSTRAINT "affectations_sujet_id_fkey" FOREIGN KEY ("sujet_id") REFERENCES "pfe"."sujets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pfe"."affectations" ADD CONSTRAINT "affectations_candidature_id_fkey" FOREIGN KEY ("candidature_id") REFERENCES "pfe"."candidatures"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pfe"."documents" ADD CONSTRAINT "documents_affectation_id_fkey" FOREIGN KEY ("affectation_id") REFERENCES "pfe"."affectations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pfe"."soutenances" ADD CONSTRAINT "soutenances_affectation_id_fkey" FOREIGN KEY ("affectation_id") REFERENCES "pfe"."affectations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pfe"."jury_membres" ADD CONSTRAINT "jury_membres_soutenance_id_fkey" FOREIGN KEY ("soutenance_id") REFERENCES "pfe"."soutenances"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Une seule ligne de réglages des avis (reprise de l'ancienne application).
ALTER TABLE "pfe"."reglages_notification" ADD CONSTRAINT "reglages_notification_une_ligne" CHECK ("id" = 1);

-- Journal des opérations : ajout seul (repris de l'ancienne application).
CREATE FUNCTION "pfe"."journal_ajout_seul"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Le journal des opérations ne peut pas être modifié';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "journal_ajout_seul"
  BEFORE UPDATE OR DELETE ON "pfe"."journal"
  FOR EACH ROW EXECUTE FUNCTION "pfe"."journal_ajout_seul"();
