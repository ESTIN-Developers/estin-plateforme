-- Séquences d'identifiants des personnes (ADR-0008).
--
-- Les identifiants `etu-NNNN` et `ens-NNNN` sont attribués par le noyau à la création. Une
-- séquence PostgreSQL garantit qu'aucun numéro n'est attribué deux fois, même sous créations
-- concurrentes, et qu'un numéro n'est jamais réattribué après suppression logique.
--
-- Les salles n'utilisent pas de séquence : leur identifiant `sal-…` est dérivé du code unique
-- fourni à la création (ADR-0004), puis reste stable même si le code change.

-- CreateSequence
CREATE SEQUENCE "core_data"."student_id_seq" AS INTEGER START WITH 1;

-- CreateSequence
CREATE SEQUENCE "core_data"."teacher_id_seq" AS INTEGER START WITH 1;

-- Aligne les séquences sur les données déjà présentes (base de développement existante).
-- `setval(…, n, false)` : le prochain `nextval` renvoie `n`. Le seed fixe les mêmes valeurs
-- après un rechargement complet (`scripts/seed.mjs`).
SELECT
  setval(
    'core_data.student_id_seq',
    COALESCE(
      (
        SELECT MAX(SUBSTRING("id" FROM 5)::INTEGER)
        FROM "core_data"."students"
        WHERE "id" ~ '^etu-[0-9]{4}$'
      ),
      0
    ) + 1,
    false
  );

SELECT
  setval(
    'core_data.teacher_id_seq',
    COALESCE(
      (
        SELECT MAX(SUBSTRING("id" FROM 5)::INTEGER)
        FROM "core_data"."teachers"
        WHERE "id" ~ '^ens-[0-9]{4}$'
      ),
      0
    ) + 1,
    false
  );
