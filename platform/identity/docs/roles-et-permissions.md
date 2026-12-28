# Rôles et permissions de base

- **Statut** : brouillon publié — **à valider en comité d'architecture**
- **Version** : 0.2 (Sprint 2, catalogue machine A1-03)
- **Propriétaire** : P1 — Identité et accès

Ce document fixe les rôles portés par le jeton et la matrice des permissions de base sur le socle.
Chaque équipe métier s'en sert pour décider quels rôles autoriser sur ses propres endpoints.

## 1. Rôles

Quatre rôles applicatifs. Leur **code** (colonne de gauche) est la valeur exacte présente dans le
claim `roles` du jeton et dans `@Roles(...)` : minuscules, ASCII, `kebab-case`, en anglais comme
tous les identifiants de code.

| Code (jeton) | Libellé affiché | Qui | Préfixe d'identifiant |
|---|---|---|---|
| `student` | Étudiant | Toute personne inscrite à l'école | `etu-` |
| `teacher` | Enseignant | Enseignants permanents et vacataires | `ens-` |
| `administration` | Administration | Personnel administratif (scolarité, stages, direction des études…) | `adm-` |
| `department-head` | Chef de département | Enseignant désigné responsable d'un département | `ens-` (c'est un enseignant) |

Règles :

- **Un utilisateur peut cumuler plusieurs rôles.** Un chef de département a toujours aussi le rôle
  `teacher` : `roles: ["teacher", "department-head"]`.
- **Aucun rôle implicite.** Un compte authentifié sans rôle n'a accès à rien (sauf `GET /api/v1/identity/me`).
- **Pas de hiérarchie automatique.** `department-head` n'hérite de rien : si un endpoint accepte les
  enseignants **et** les chefs de département, il liste les deux rôles.
- **Le rôle ne dit pas le périmètre.** « Son département », « ses propres données » se vérifient
  dans le code du module avec les claims `person_id` et `department_id` (voir [format-jwt.md](format-jwt.md)).
- Ajouter un rôle (ex. `company-tutor` pour les tuteurs de stage) = ajout non cassant, annoncé au
  Scrum of Scrums. Renommer ou retirer un rôle = changement cassant (comité + ADR).
- L'administration de Keycloak (console) n'est **pas** un rôle applicatif : elle relève du compte
  administrateur du serveur, hors du realm `estin`.

## 2. Portées

La matrice utilise trois portées, vérifiées par le module à partir du jeton :

| Portée | Signification | Vérification |
|---|---|---|
| **Soi** | Uniquement les données de la personne connectée | `ressource.personId === token.person_id` |
| **Département** | Les données rattachées au département de la personne | `ressource.departmentId === token.department_id` |
| **Tout** | Toutes les données | rôle suffisant |

## 3. Matrice des permissions de base (socle)

Une permission s'écrit `<module>:<ressource>:<action>` (ex. `core-data:students:read`). Elle est
déduite des rôles et publiée dans le catalogue machine [`contracts/roles.json`](../contracts/roles.json)
(source : `@estin/identity-core`, `ROLE_CATALOG`) ; le contrôle effectif reste fait par
`@Roles(...)` + portée dans le code (voir [A1-roles.md](A1-roles.md)).

Légende : ✅ Tout · 🏢 Département · 👤 Soi · — refusé.

### Identité (P1)

| Permission | `student` | `teacher` | `department-head` | `administration` |
|---|---|---|---|---|
| `identity:me:read` — lire son profil de jeton | 👤 | 👤 | 👤 | 👤 |
| `identity:role-assignments:read` | — | — | 🏢 | ✅ |
| `identity:role-assignments:write` | — | — | — | ✅ |
| `identity:audit-events:read` — journal d'audit des comptes (A1-06) | — | — | — | ✅ |

### Référentiel (P2 — données de référence)

| Permission | `student` | `teacher` | `department-head` | `administration` |
|---|---|---|---|---|
| `core-data:students:read` | 👤 | ✅ ¹ | ✅ ¹ | ✅ |
| `core-data:students:write` | — | — | — | ✅ |
| `core-data:teachers:read` (annuaire) | ✅ ² | ✅ | ✅ | ✅ |
| `core-data:teachers:write` | — | — | — | ✅ |
| `core-data:departments:read` | ✅ | ✅ | ✅ | ✅ |
| `core-data:departments:write` | — | — | — | ✅ |
| `core-data:promotions:read` | ✅ | ✅ | ✅ | ✅ |
| `core-data:promotions:write` | — | — | 🏢 | ✅ |
| `core-data:academic-years:read` | ✅ | ✅ | ✅ | ✅ |
| `core-data:academic-years:write` | — | — | — | ✅ |
| `core-data:rooms:read` | ✅ | ✅ | ✅ | ✅ |
| `core-data:rooms:write` | — | — | — | ✅ |

¹ Proposition à discuter : un enseignant lit les fiches étudiants (nom, promotion, groupe) car il en a
besoin pour les notes, stages et PFE ; les champs sensibles (date de naissance, contact personnel)
restent réservés à `administration` et à l'étudiant lui-même. P2 décide du découpage des champs.
² Annuaire réduit : nom, département, adresse électronique professionnelle.

### Notifications et fichiers (P2)

| Permission | `student` | `teacher` | `department-head` | `administration` |
|---|---|---|---|---|
| `core-data:notifications:read` (les siennes) | 👤 | 👤 | 👤 | 👤 |
| `core-data:notifications:send` | — | ✅ ³ | ✅ ³ | ✅ |
| `core-data:files:upload` | 👤 | 👤 | 👤 | ✅ |
| `core-data:files:read` | 👤 ⁴ | 👤 ⁴ | 🏢 ⁴ | ✅ |

³ Envoi à des destinataires liés à son activité (ses étudiants, son département) ; le contrôle fin
relève du module appelant. ⁴ Plus les fichiers explicitement partagés avec la personne.

### Modules métier (règle générale)

Chaque module métier publie sa propre matrice dans son README, sur le même modèle, **avant**
d'implémenter ses endpoints (le contrat avant le code). P1 relit les matrices lors de la revue des PR.
Tout endpoint absent de la matrice est fermé.

## 4. Points soumis au comité

1. Les quatre codes de rôle (`student`, `teacher`, `administration`, `department-head`) et le cumul autorisé.
2. Pas de hiérarchie implicite entre rôles.
3. La lecture des fiches étudiants par les enseignants (note ¹).
4. Le contrôle par rôle + portée au Sprint 0, sans permissions dans le jeton (voir [ADR-0003](../../../docs/adr/0003-claims-du-jeton.md)).
