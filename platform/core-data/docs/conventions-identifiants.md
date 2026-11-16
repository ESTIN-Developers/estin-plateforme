# Convention d'identifiants du référentiel

Proposée par P2 (voir [ADR-0004](../../../docs/adr/0004-identifiants-referentiel.md), statut `Proposé`).
Elle suit la convention commune `<préfixe>-<4 chiffres>` publiée par P1
([comptes-de-test.md](../../identity/docs/comptes-de-test.md)) pour les personnes et les départements.
**P2 fait foi pour les personnes et les départements** ; P1 refait ses comptes de test à partir de ce jeu de données.

## Format

| Objet | Format | Exemple | Dans le jeu de données |
|---|---|---|---|
| Étudiant | `etu-` + 4 chiffres | `etu-0083` | `etu-0001` … `etu-0106` |
| Enseignant | `ens-` + 4 chiffres | `ens-0009` | `ens-0001` … `ens-0024` |
| Personnel administratif | `adm-` + 4 chiffres | `adm-0001` | réservé (pas de fiche au Sprint 0) |
| Compte technique sans fiche | `tst-` + 4 chiffres | `tst-0001` | propriété de P1, jamais dans le référentiel |
| Département | `dep-` + 4 chiffres | `dep-0002` | `dep-0001`, `dep-0002`, `dep-0003` |
| Année universitaire | `au-AAAA-AAAA` | `au-2026-2027` | `au-2025-2026`, `au-2026-2027` (en cours) |
| Promotion | `pro-<année de début>-<niveau>[-<département>]` | `pro-2026-3cs-ia` | 10 promotions |
| Groupe | `grp-<promotion sans pro->-g<n>` | `grp-2026-3cs-ia-g1` | 12 groupes## Lien avec le jeton (P1)

L'identifiant d'une personne est le claim **`person_id`** du jeton, ainsi que son login Keycloak
(`preferred_username`). Le claim `department_id` est l'identifiant de département ci-dessus
(`dep-0001`…). Pas de table de correspondance : la même valeur partout.

Départements du jeu de données :

| Identifiant | Code | Département | Chef |
|---|---|---|---|
| `dep-0001` | CP | Département du cycle préparatoire | `ens-0001` |
| `dep-0002` | IA | Département intelligence artificielle et science des données | `ens-0009` |
| `dep-0003` | CYB | Département cybersécurité | `ens-0017` |

## Comptes de test proposés à P1

Les identifiants des comptes actuels de P1 existent tous dans le jeu de données, mais pas toujours
avec le département ou la fonction que supposait le scénario. Pour chaque scénario, la personne
du référentiel à utiliser :

| Scénario de P1 | Compte P1 actuel | Personne P2 | Rôles | `department_id` |
|---|---|---|---|---|
| Parcours étudiant | `etu-0001` | `etu-0001` Idir Boukhalfa, 1CP G1 | `student` | `dep-0001` |
| Isolement entre départements | `etu-0002` (P2 : 1CP, `dep-0001`) | **`etu-0083`** Karim Ouali, 3CS-IA | `student` | `dep-0002` |
| Parcours enseignant | `ens-0001` (P2 : chef du CP) | **`ens-0002`** Rayan Yahiaoui | `teacher` | `dep-0001` |
| Enseignant d'un autre département | `ens-0002` (P2 : `dep-0001`) | **`ens-0010`** Meriem Lounis | `teacher` | `dep-0002` |
| Chef de département | `ens-0003` (P2 : enseignant) | **`ens-0001`** Amina Ferhat | `teacher`, `department-head` | `dep-0001` |
| Chef hors de son département | `ens-0004` (P2 : enseignant) | **`ens-0009`** Idir Saidi | `teacher`, `department-head` | `dep-0002` |
| Administration | `adm-0001` | `adm-0001` (pas de fiche au Sprint 0) | `administration` | — |
| Sans rôle | `tst-0001` | aucune fiche (préfixe `tst-` de P1) | — | — |

Noms affichés (`name`, `given_name`, `family_name`) et e-mail : ceux de la fiche
(`data/students.json`, `data/teachers.json`). Les e-mails sont sur les domaines réservés
`etu.estin.test` (étudiants) et `estin.test` (enseignants) : aucun courriel réel ne peut en partir.
`node platform/core-data/mock/token.mjs <identifiant>` produit un jeton de maquette avec exactement
ces claims.

| Cheffe du département cybersécurité | |
| `administration` | `adm-0001` | Agent de scolarité (pas de fiche P2) | |

Les noms exacts sont dans `data/students.json` et `data/teachers.json`. Les e-mails sont sur les
domaines réservés `etu.estin.test` (étudiants) et `estin.test` (enseignants) : aucun courriel
réel ne peut partir vers ces adresses.

## Stabilité

Le jeu de données est **généré de façon déterministe** (`scripts/generate-data.mjs`, graine fixe) :
les identifiants ci-dessus et les personnes associées ne changent pas d'une génération à l'autre.
Toute modification qui déplacerait un identifiant existant sera annoncée au Scrum of Scrums.

Seul changement depuis la v0.1.0 : les départements `dep-cp`, `dep-ia`, `dep-cyb` deviennent
`dep-0001`, `dep-0002`, `dep-0003` (alignement sur le claim `department_id` de P1, motif `^dep-[0-9]{4}$`).
