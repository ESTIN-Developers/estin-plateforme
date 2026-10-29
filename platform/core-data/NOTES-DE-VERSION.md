# Notes de version — Noyau de données (P2)

## 0.1.0 — Sprint 0 (2026-10-29) — brouillon publié

Première publication du référentiel en lecture. **Brouillon** : le contrat peut encore évoluer
jusqu'à la fin du Sprint 0 (validation du modèle en comité, format du JWT de P1). Ensuite, il ne
change plus sans préavis (règle de stabilité).

### Nouveautés

- Contrat OpenAPI 3.1 `GET /api/v1/core-data/…` : `students`, `teachers`, `cohorts`, `rooms`,
  `departments`, `academic-years` (liste et fiche), pagination, filtres, tri, lecture groupée `ids`.
- Jeu de données fictives : 106 étudiants, 24 enseignants, 3 départements, 10 promotions (12 groupes),
  2 années universitaires, 21 salles.
- Deux maquettes : Prism (port 4010) et maquette alimentée par les données (port 4011).
- Convention d'identifiants `etu-NNNN`, `ens-NNNN`… (ADR-0003, `Proposé`).

### Exemple d'utilisation (équipe PFE)

```bash
node platform/core-data/mock/server.mjs
# Étudiants de 3CS en cybersécurité, puis les encadrants possibles du même département
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/students?level=3CS&departmentId=dep-cyb"
curl -H "Authorization: Bearer dev" "http://localhost:4011/api/v1/core-data/teachers?departmentId=dep-cyb&employmentStatus=permanent"
```

Le module PFE ne stocke que `studentId` et `supervisorId` (ex. `etu-0091`, `ens-0018`) et relit
les noms via `GET /students?ids=…` et `GET /teachers?ids=…`.

### Limites connues

- Sécurité provisoire : rôles proposés par P2 en attendant ceux de P1 ; jeton non vérifié par les maquettes.
- Format d'erreur : copie locale du schéma `Error`, à remplacer par celui publié par P3.
- Pas d'écriture, pas d'historique des inscriptions, pas de matières (voir le modèle).
