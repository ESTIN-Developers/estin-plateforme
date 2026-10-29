# Convention d'identifiants du référentiel

Proposée par P2 (voir [ADR-0003](../../../docs/adr/0003-identifiants-referentiel.md), statut `Proposé`).
**P1 s'aligne sur cette convention pour les comptes de test.**

## Format

| Objet | Format | Exemple | Dans le jeu de données |
|---|---|---|---|
| Étudiant | `etu-` + 4 chiffres | `etu-0083` | `etu-0001` … `etu-0106` |
| Enseignant | `ens-` + 4 chiffres | `ens-0009` | `ens-0001` … `ens-0024` |
| Personnel administratif | `adm-` + 4 chiffres | `adm-0001` | réservé (pas de fiche au Sprint 0) |
| Département | `dep-` + code | `dep-ia` | `dep-cp`, `dep-ia`, `dep-cyb` |
| Année universitaire | `au-AAAA-AAAA` | `au-2026-2027` | `au-2025-2026`, `au-2026-2027` (en cours) |
| Promotion | `pro-<année de début>-<niveau>[-<département>]` | `pro-2026-3cs-ia` | 10 promotions |
| Groupe | `grp-<promotion sans pro->-g<n>` | `grp-2026-3cs-ia-g1` | 12 groupes |
| Salle | `sal-` + code de salle | `sal-c101` | 21 salles |

Règles :

- Minuscules, chiffres et tirets ; **jamais réattribués**, jamais modifiés.
- Les modules les stockent tels quels (type texte, 40 caractères au plus) et ne les décodent pas.
- Les identifiants des personnes sont aussi l'identifiant **porté par le jeton** (voir ci-dessous).

## Lien avec les comptes de test de P1

Pour que le jeton d'un compte de test désigne une personne du jeu de données :

- l'identifiant de la personne (`etu-NNNN`, `ens-NNNN`) doit figurer dans le JWT — dans `sub`
  ou dans un claim dédié (proposition : `personId`) ; **à confirmer par P1** ;
- le nom d'utilisateur Keycloak peut être cet identifiant, et l'e-mail celui de la fiche.

Comptes suggérés à P1 (un par rôle, tous fictifs) :

| Rôle proposé | Identifiant | Personne | Pourquoi ce choix |
|---|---|---|---|
| `student` | `etu-0083` | Karim Ouali, 3CS-IA | Étudiant de fin de cycle (stages, PFE) |
| `student` | `etu-0001` | Idir Boukhalfa, 1CP G1 | Étudiant du cycle préparatoire (EDT) |
| `teacher` | `ens-0010` | Enseignant du département IA | Encadrant PFE |
| `department_head` | `ens-0009` | Chef du département IA | Validation des sujets |
| `department_head` | `ens-0017` | Cheffe du département cybersécurité | |
| `administration` | `adm-0001` | Agent de scolarité (pas de fiche P2) | |

Les noms exacts sont dans `data/students.json` et `data/teachers.json`. Les e-mails sont sur les
domaines réservés `etu.estin.test` (étudiants) et `estin.test` (enseignants) : aucun courriel
réel ne peut partir vers ces adresses.

## Stabilité

Le jeu de données est **généré de façon déterministe** (`scripts/generate-data.mjs`, graine fixe) :
les identifiants ci-dessus et les personnes associées ne changent pas d'une génération à l'autre.
Toute modification qui déplacerait un identifiant existant sera annoncée au Scrum of Scrums.
