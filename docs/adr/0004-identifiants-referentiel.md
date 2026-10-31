# ADR-0004 — Identifiants et forme de l'API du référentiel

- **Statut** : Proposé
- **Date** : 2026-10-29
- **Proposé par** : P2 — Noyau de données
- **Équipes impactées** : P1 (comptes de test, contenu du JWT), toutes les équipes métier qui
  stockent des références vers des étudiants, enseignants, promotions ou salles

## Contexte

Le noyau est l'unique source de vérité des données de référence (principe 4 du cadre de travail).
Chaque module métier conserve donc des **références** vers ces données (un stage pointe vers un
étudiant et un encadrant, un créneau vers une salle et un groupe). La forme de ces identifiants,
et la manière de résoudre une liste de références, engagent toutes les équipes pour l'année :
les changer après le Sprint 0 serait une modification cassante. P1 crée en parallèle les comptes
de test et doit relier un jeton à une personne du jeu de données.

## Options envisagées

1. **UUID** — standard, sans collision, mais illisible dans les journaux, les tests et les
   démonstrations ; impossible à mémoriser pour vingt équipes d'étudiants.
2. **Entiers auto-incrémentés** — simples, mais ambigus entre types (`42` : étudiant ou salle ?)
   et liés à une base de données précise.
3. **Matricule officiel** comme identifiant — parlant, mais c'est une donnée métier qui peut
   être corrigée, et une donnée personnelle à ne pas répandre dans tous les modules.
4. **Identifiant texte à préfixe de type** (`etu-0083`, `ens-0009`, `pro-2026-3cs-ia`, `sal-c101`) —
   lisible, typé par son préfixe, indépendant de la base, validable par une expression régulière.

## Décision

Option 4. Les objets du référentiel ont un identifiant texte stable, à préfixe de type, jamais
réattribué ; le détail est dans [conventions-identifiants.md](../../platform/core-data/docs/conventions-identifiants.md).
Personnes et départements suivent le format commun `<préfixe>-<4 chiffres>` (`etu-0083`,
`ens-0009`, `adm-0001`, `dep-0002`), partagé avec P1 ; promotions, groupes, années et salles gardent
un identifiant lisible (`pro-2026-3cs-ia`, `sal-c101`). L'identifiant d'une personne est aussi celui
que porte son jeton (claim `person_id`, [ADR-0003](0003-claims-du-jeton.md)), et celui d'un département
le claim `department_id`.

Corollaires pour l'API du référentiel (`/api/v1/core-data/…`) :

- chemins, champs JSON et valeurs d'énumération en anglais (identifiants de code), libellés en français ;
- listes paginées `{ data, pagination }` avec `page` et `pageSize` (100 au plus) ;
- lecture groupée `?ids=…` (100 identifiants au plus) pour résoudre en un appel les références d'un module ;
- champs personnels sensibles (date et lieu de naissance) réservés aux rôles qui en ont besoin.

## Conséquences

- Les modules stockent les identifiants en texte (40 caractères au plus) et ne les décodent pas.
- P1 utilise ces identifiants pour les comptes de test et les place dans le JWT (claims
  `person_id` et `department_id`).
- Les journaux, tests et démonstrations restent lisibles sans jointure.
- Le noyau doit garantir l'unicité et la non-réattribution (contrôlé par `scripts/check-data.mjs`
  sur le jeu de données ; par contrainte en base plus tard).
- Un identifiant n'encode rien sur lequel un module peut s'appuyer : l'année ou le niveau d'une
  promotion se lisent dans ses champs, pas dans son identifiant.
