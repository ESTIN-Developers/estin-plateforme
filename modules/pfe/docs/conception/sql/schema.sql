-- Plateforme de gestion des PFE · ESTIN
-- Tables finales de la base PostgreSQL.
--
-- Généré par conception/outils/schema.py à partir d'une base vide passée par toutes les
-- migrations de apps/api/prisma/migrations. Les migrations restent la source de vérité :
-- ce script sert à lire le schéma d'un coup d'œil et à le recréer à l'identique.

-- ========== Types énumérés ==========

CREATE TYPE "CategorieJournal" AS ENUM (
  'SUJET',
  'AFFECTATION',
  'DOCUMENT',
  'SOUTENANCE',
  'ACCES',
  'COMPTE',
  'PARAMETRE'
);

CREATE TYPE "DecisionJury" AS ENUM (
  'ADMIS',
  'ADMIS_AVEC_CORRECTIONS',
  'AJOURNE'
);

CREATE TYPE "Role" AS ENUM (
  'ADMIN',
  'ENSEIGNANT',
  'ETUDIANT'
);

CREATE TYPE "RoleJury" AS ENUM (
  'PRESIDENT',
  'EXAMINATEUR',
  'ENCADRANT'
);

CREATE TYPE "StatutCandidature" AS ENUM (
  'EN_ATTENTE',
  'ACCEPTEE',
  'REFUSEE',
  'RETIREE'
);

CREATE TYPE "StatutSoutenance" AS ENUM (
  'PROGRAMMEE',
  'RAPPORT_DEPOSE'
);

CREATE TYPE "StatutSujet" AS ENUM (
  'BROUILLON',
  'SOUMIS',
  'EN_VERIFICATION',
  'A_MODIFIER',
  'VALIDE',
  'REFUSE',
  'CLOTURE'
);

CREATE TYPE "TypeDocument" AS ENUM (
  'AUTORISATION',
  'MEMOIRE',
  'PLAGIAT',
  'RAPPORT_SOUTENANCE'
);

-- ========== Comptes et accès ==========

-- Comptes
-- Un compte par personne : étudiant, enseignant ou scolarité. Les comptes viennent des listes
-- de l'école (import CSV), jamais d'une inscription.
CREATE TABLE users (
  id serial,
  email text NOT NULL,
  password_hash text,
  role "Role" NOT NULL,
  prenom text NOT NULL,
  nom text NOT NULL,
  actif boolean NOT NULL DEFAULT true,
  echecs_connexion integer NOT NULL DEFAULT 0,
  bloque_jusqua timestamp(3) with time zone,
  derniere_connexion timestamp(3) with time zone,
  created_at timestamp(3) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp(3) with time zone NOT NULL,
  CONSTRAINT users_pkey PRIMARY KEY (id)
);

CREATE UNIQUE INDEX users_email_key ON users (email);
CREATE INDEX users_role_idx ON users (role);

-- Sessions
-- Sessions ouvertes. Le navigateur garde le jeton dans un cookie httpOnly ; la base n'en garde
-- que l'empreinte.
CREATE TABLE sessions (
  id serial,
  user_id integer NOT NULL,
  token_hash text NOT NULL,
  created_at timestamp(3) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at timestamp(3) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at timestamp(3) with time zone NOT NULL,
  revoked_at timestamp(3) with time zone,
  CONSTRAINT sessions_pkey PRIMARY KEY (id),
  CONSTRAINT sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE UNIQUE INDEX sessions_token_hash_key ON sessions (token_hash);
CREATE INDEX sessions_user_id_idx ON sessions (user_id);

-- Liens de réinitialisation
-- Liens « Mot de passe oublié » envoyés par courriel, valables une heure et une seule fois.
CREATE TABLE password_reset_tokens (
  id serial,
  user_id integer NOT NULL,
  token_hash text NOT NULL,
  expires_at timestamp(3) with time zone NOT NULL,
  used_at timestamp(3) with time zone,
  created_at timestamp(3) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT password_reset_tokens_pkey PRIMARY KEY (id),
  CONSTRAINT password_reset_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE UNIQUE INDEX password_reset_tokens_token_hash_key ON password_reset_tokens (token_hash);
CREATE INDEX password_reset_tokens_user_id_idx ON password_reset_tokens (user_id);

-- Connexions Google en cours
-- Demandes de connexion avec Google entre le départ vers Google et le retour. Usage unique, 10
-- minutes au plus.
CREATE TABLE connexions_google (
  id serial,
  etat_hash text NOT NULL,
  verificateur text NOT NULL,
  nonce text NOT NULL,
  expires_at timestamp(3) with time zone NOT NULL,
  created_at timestamp(3) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT connexions_google_pkey PRIMARY KEY (id)
);

CREATE UNIQUE INDEX connexions_google_etat_hash_key ON connexions_google (etat_hash);
CREATE INDEX connexions_google_expires_at_idx ON connexions_google (expires_at);

-- Étudiants
-- Données de scolarité d'un compte étudiant, reprises de la base de l'école.
CREATE TABLE etudiants (
  id serial,
  user_id integer NOT NULL,
  matricule text NOT NULL,
  niveau text NOT NULL,
  specialite text NOT NULL,
  groupe text NOT NULL,
  CONSTRAINT etudiants_pkey PRIMARY KEY (id),
  CONSTRAINT etudiants_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE UNIQUE INDEX etudiants_matricule_key ON etudiants (matricule);
CREATE INDEX etudiants_specialite_groupe_idx ON etudiants (specialite, groupe);
CREATE UNIQUE INDEX etudiants_user_id_key ON etudiants (user_id);

-- Enseignants
-- Données d'un compte enseignant.
CREATE TABLE enseignants (
  id serial,
  user_id integer NOT NULL,
  titre text NOT NULL,
  domaine text NOT NULL,
  bureau text,
  jure_autorise boolean NOT NULL DEFAULT true,
  CONSTRAINT enseignants_pkey PRIMARY KEY (id),
  CONSTRAINT enseignants_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE UNIQUE INDEX enseignants_user_id_key ON enseignants (user_id);

-- ========== Campagne et paramètres ==========

-- Campagnes
-- Une campagne par année universitaire : calendrier et limites. Une seule est active.
CREATE TABLE campagnes (
  id serial,
  annee text NOT NULL,
  active boolean NOT NULL DEFAULT false,
  fin_propositions date NOT NULL,
  publication_sujets date NOT NULL,
  ouverture_candidatures date NOT NULL,
  cloture_candidatures date NOT NULL,
  max_candidatures integer NOT NULL DEFAULT 3,
  min_sujets_par_enseignant integer NOT NULL DEFAULT 2,
  max_sujets_par_enseignant integer NOT NULL DEFAULT 3,
  max_etudiants_par_sujet integer NOT NULL DEFAULT 2,
  duree_soutenance_min integer NOT NULL DEFAULT 60,
  taille_max_memoire_mo integer NOT NULL DEFAULT 20,
  taille_max_document_mo integer NOT NULL DEFAULT 10,
  remplacement_autorise boolean NOT NULL DEFAULT true,
  updated_at timestamp(3) with time zone NOT NULL,
  CONSTRAINT campagnes_pkey PRIMARY KEY (id)
);

CREATE UNIQUE INDEX campagnes_annee_key ON campagnes (annee);

-- Salles
-- Salles où les soutenances peuvent avoir lieu.
CREATE TABLE salles (
  id serial,
  nom text NOT NULL,
  batiment text NOT NULL,
  capacite integer NOT NULL,
  equipement text,
  disponible boolean NOT NULL DEFAULT true,
  remarque text,
  CONSTRAINT salles_pkey PRIMARY KEY (id)
);

CREATE UNIQUE INDEX salles_nom_key ON salles (nom);

-- Plages de soutenance
-- Créneaux ouverts aux soutenances, en heure locale de l'établissement.
CREATE TABLE plages_soutenance (
  id serial,
  date date NOT NULL,
  debut character varying(5) NOT NULL,
  fin character varying(5) NOT NULL,
  CONSTRAINT plages_soutenance_pkey PRIMARY KEY (id)
);

CREATE UNIQUE INDEX plages_soutenance_date_debut_key ON plages_soutenance (date, debut);

-- Réglages des courriels
-- Une seule ligne (id = 1), choisie par la scolarité. Le serveur d'envoi et son mot de passe
-- restent dans la configuration du serveur (SMTP_URL).
CREATE TABLE reglages_courriel (
  id integer NOT NULL DEFAULT 1,
  nom_expediteur text,
  adresse_reponse text,
  evenements jsonb NOT NULL DEFAULT '{}'::jsonb,
  dernier_envoi_le timestamp(3) with time zone,
  derniere_erreur_le timestamp(3) with time zone,
  derniere_erreur text,
  updated_at timestamp(3) with time zone NOT NULL,
  CONSTRAINT reglages_courriel_pkey PRIMARY KEY (id),
  CONSTRAINT reglages_courriel_une_ligne CHECK ((id = 1))
);

-- ========== Sujets, candidatures et affectations ==========

-- Sujets
-- Sujets proposés par les enseignants, vérifiés par la scolarité, publiés au catalogue une
-- fois validés.
CREATE TABLE sujets (
  id serial,
  ref text NOT NULL,
  campagne_id integer NOT NULL,
  enseignant_id integer NOT NULL,
  titre character varying(120) NOT NULL,
  domaine text NOT NULL,
  description text NOT NULL,
  problematique text NOT NULL,
  objectifs text[],
  technologies text[],
  competences text NOT NULL,
  conditions text,
  capacite integer NOT NULL,
  statut "StatutSujet" NOT NULL DEFAULT 'BROUILLON'::"StatutSujet",
  recherche text NOT NULL DEFAULT ''::text,
  soumis_le timestamp(3) with time zone,
  decide_le timestamp(3) with time zone,
  motif_refus text,
  remarque text,
  modifier_avant date,
  created_at timestamp(3) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp(3) with time zone NOT NULL,
  CONSTRAINT sujets_pkey PRIMARY KEY (id),
  CONSTRAINT sujets_campagne_id_fkey FOREIGN KEY (campagne_id) REFERENCES campagnes(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT sujets_enseignant_id_fkey FOREIGN KEY (enseignant_id) REFERENCES enseignants(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE INDEX sujets_campagne_id_statut_idx ON sujets (campagne_id, statut);
CREATE INDEX sujets_enseignant_id_idx ON sujets (enseignant_id);
CREATE UNIQUE INDEX sujets_ref_key ON sujets (ref);

-- Candidatures
-- Candidatures des étudiants aux sujets publiés. Une seule par étudiant et par sujet.
CREATE TABLE candidatures (
  id serial,
  sujet_id integer NOT NULL,
  etudiant_id integer NOT NULL,
  message character varying(800),
  statut "StatutCandidature" NOT NULL DEFAULT 'EN_ATTENTE'::"StatutCandidature",
  motif text,
  envoyee_le timestamp(3) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decidee_le timestamp(3) with time zone,
  CONSTRAINT candidatures_pkey PRIMARY KEY (id),
  CONSTRAINT candidatures_etudiant_id_fkey FOREIGN KEY (etudiant_id) REFERENCES etudiants(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT candidatures_sujet_id_fkey FOREIGN KEY (sujet_id) REFERENCES sujets(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE INDEX candidatures_etudiant_id_statut_idx ON candidatures (etudiant_id, statut);
CREATE UNIQUE INDEX candidatures_sujet_id_etudiant_id_key ON candidatures (sujet_id, etudiant_id);
CREATE INDEX candidatures_sujet_id_statut_idx ON candidatures (sujet_id, statut);

-- Affectations
-- Affectation définitive d'un étudiant à un sujet, une seule par étudiant. Elle porte le
-- dossier du PFE : pièces, soutenance, archivage.
CREATE TABLE affectations (
  id serial,
  etudiant_id integer NOT NULL,
  sujet_id integer NOT NULL,
  candidature_id integer,
  affecte_par_id integer NOT NULL,
  affecte_le timestamp(3) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  archive_le timestamp(3) with time zone,
  CONSTRAINT affectations_pkey PRIMARY KEY (id),
  CONSTRAINT affectations_affecte_par_id_fkey FOREIGN KEY (affecte_par_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT affectations_candidature_id_fkey FOREIGN KEY (candidature_id) REFERENCES candidatures(id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT affectations_etudiant_id_fkey FOREIGN KEY (etudiant_id) REFERENCES etudiants(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT affectations_sujet_id_fkey FOREIGN KEY (sujet_id) REFERENCES sujets(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE UNIQUE INDEX affectations_candidature_id_key ON affectations (candidature_id);
CREATE UNIQUE INDEX affectations_etudiant_id_key ON affectations (etudiant_id);
CREATE INDEX affectations_sujet_id_idx ON affectations (sujet_id);

-- ========== Dossier et soutenance ==========

-- Pièces du dossier
-- Fichiers PDF du dossier. Chaque dépôt crée une version ; la plus récente est en vigueur.
CREATE TABLE documents (
  id serial,
  affectation_id integer NOT NULL,
  type "TypeDocument" NOT NULL,
  version integer NOT NULL,
  nom_fichier text NOT NULL,
  cle_stockage text NOT NULL,
  taille integer NOT NULL,
  sha256 text NOT NULL,
  depose_par_id integer NOT NULL,
  depose_le timestamp(3) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT documents_pkey PRIMARY KEY (id),
  CONSTRAINT documents_affectation_id_fkey FOREIGN KEY (affectation_id) REFERENCES affectations(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT documents_depose_par_id_fkey FOREIGN KEY (depose_par_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE UNIQUE INDEX documents_affectation_id_type_version_key ON documents (affectation_id, type, version);
CREATE UNIQUE INDEX documents_cle_stockage_key ON documents (cle_stockage);

-- Soutenances
-- Soutenance programmée pour un dossier complet : salle, horaire, jury, puis décision et note.
CREATE TABLE soutenances (
  id serial,
  ref text NOT NULL,
  affectation_id integer NOT NULL,
  salle_id integer NOT NULL,
  debut timestamp(3) with time zone NOT NULL,
  fin timestamp(3) with time zone NOT NULL,
  observations text,
  statut "StatutSoutenance" NOT NULL DEFAULT 'PROGRAMMEE'::"StatutSoutenance",
  decision "DecisionJury",
  note numeric(4,2),
  programmee_par_id integer NOT NULL,
  programmee_le timestamp(3) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT soutenances_pkey PRIMARY KEY (id),
  CONSTRAINT soutenances_affectation_id_fkey FOREIGN KEY (affectation_id) REFERENCES affectations(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT soutenances_programmee_par_id_fkey FOREIGN KEY (programmee_par_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT soutenances_salle_id_fkey FOREIGN KEY (salle_id) REFERENCES salles(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE UNIQUE INDEX soutenances_affectation_id_key ON soutenances (affectation_id);
CREATE INDEX soutenances_debut_idx ON soutenances (debut);
CREATE UNIQUE INDEX soutenances_ref_key ON soutenances (ref);
CREATE INDEX soutenances_salle_id_debut_idx ON soutenances (salle_id, debut);

-- Membres du jury
-- Composition du jury : un président, un examinateur et l'encadrant.
CREATE TABLE jury_membres (
  soutenance_id integer NOT NULL,
  enseignant_id integer NOT NULL,
  role "RoleJury" NOT NULL,
  CONSTRAINT jury_membres_pkey PRIMARY KEY (soutenance_id, enseignant_id),
  CONSTRAINT jury_membres_enseignant_id_fkey FOREIGN KEY (enseignant_id) REFERENCES enseignants(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT jury_membres_soutenance_id_fkey FOREIGN KEY (soutenance_id) REFERENCES soutenances(id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX jury_membres_enseignant_id_idx ON jury_membres (enseignant_id);
CREATE UNIQUE INDEX jury_membres_soutenance_id_role_key ON jury_membres (soutenance_id, role);

-- ========== Avis et journal ==========

-- Avis
-- Avis affichés dans « Avis ». Selon les réglages, certains partent aussi par courriel.
CREATE TABLE notifications (
  id serial,
  user_id integer NOT NULL,
  texte text NOT NULL,
  lien text,
  lue boolean NOT NULL DEFAULT false,
  created_at timestamp(3) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT notifications_pkey PRIMARY KEY (id),
  CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX notifications_user_id_created_at_idx ON notifications (user_id, created_at);
CREATE INDEX notifications_user_id_lue_idx ON notifications (user_id, lue);

-- Journal des opérations
-- Décisions, dépôts, programmations, paramètres et accès refusés. Ajout seul : un déclencheur
-- refuse UPDATE et DELETE.
CREATE TABLE journal (
  id serial,
  created_at timestamp(3) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  acteur_id integer,
  categorie "CategorieJournal" NOT NULL,
  action text NOT NULL,
  objet text NOT NULL,
  cote text,
  detail text,
  CONSTRAINT journal_pkey PRIMARY KEY (id),
  CONSTRAINT journal_acteur_id_fkey FOREIGN KEY (acteur_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE INDEX journal_categorie_created_at_idx ON journal (categorie, created_at);
CREATE INDEX journal_cote_idx ON journal (cote);
CREATE INDEX journal_created_at_idx ON journal (created_at);

-- ========== Journal en ajout seul ==========

CREATE OR REPLACE FUNCTION journal_ajout_seul()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Le journal des opérations ne peut pas être modifié';
END;
$function$;

CREATE TRIGGER journal_ajout_seul BEFORE DELETE OR UPDATE ON journal FOR EACH ROW EXECUTE FUNCTION journal_ajout_seul();
