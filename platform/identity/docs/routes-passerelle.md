# Routes derrière la passerelle et principe « fermé par défaut »

- **Statut** : brouillon publié
- **Version** : 0.1 (Sprint 0)
- **Destinataires** : P3 (gabarit de module, configuration Caddy), toutes les équipes

Rappel (ADR-0002) : la passerelle = Caddy (reverse proxy) + guard global NestJS fourni par P1.
Caddy route ; le guard authentifie et autorise.

## 1. Répartition des chemins

| Chemin public | Destination | Remarque |
|---|---|---|
| `/api/v1/<module>/…` | backend NestJS (monolithe) | seule entrée des API |
| `/auth/…` | Keycloak | pages de connexion, endpoints OIDC (proposition, configuration chez P3) |
| tout le reste | coque Next.js | pages |

Aucun module n'expose de port ni de chemin hors de `/api/v1/<module>/`.

## 2. Nommage des routes

Forme : **`/api/v<majeure>/<module>/<ressource>[/<id>[/<sous-ressource>[/<id>]]]`**

| Règle | Bon | Mauvais |
|---|---|---|
| `<module>` = nom du dossier `modules/<module>` ou du périmètre plateforme, en `kebab-case` | `/api/v1/internships/…` | `/api/v1/Stages/…` |
| Ressources : noms au **pluriel**, anglais, `kebab-case` | `/defense-sessions` | `/getDefenseSession` |
| Pas de verbe dans le chemin ; l'action = méthode HTTP | `POST /internships` | `POST /internships/create` |
| Identifiant dans le chemin, tel quel | `/students/etu-0001` | `/students?id=etu-0001` |
| Filtres, tri, pagination en paramètres de requête `camelCase` | `?departmentId=dep-0002&page=2&pageSize=20` | `/students/department/dep-0002` |
| Imbrication limitée à deux niveaux | `/internships/12/reports` | `/departments/x/promotions/y/students/z/grades` |
| Action métier non CRUD : sous-ressource nominale | `POST /internships/12/validation` | `POST /internships/12/validate` |
| « Ma » ressource : alias `me` | `GET /api/v1/identity/me` | `GET /api/v1/identity/current-user` |

Préfixes réservés aux équipes plateforme : `identity` (P1), `core-data` (P2), `shell` (P3).
Un module métier choisit son nom à la création de son dossier ; P3 vérifie l'unicité.

Versionnement : `v1` pour tout le monde au départ. Un changement cassant d'un module crée
`/api/v2/<module>/…` qui coexiste avec `v1` au moins un sprint (règle de stabilité du cadre).

## 3. Fermé par défaut

1. **Le guard P1 est global.** Il s'applique à toutes les routes du monolithe ; un module ne
   l'enregistre pas et ne peut pas le désactiver.
2. **Une route sans `@Roles(...)` est refusée (403), même avec un jeton valide.** Oublier
   d'annoter une route la ferme, elle ne l'ouvre jamais.
3. `@Roles()` vide est refusé au démarrage (erreur de configuration).
4. **Exceptions publiques** : uniquement via `@Public()`, réservé aux sondes de santé
   (`GET /api/v1/<module>/health`) et à de rares cas validés par P1 en revue de code. Toute PR
   ajoutant `@Public()` requiert l'approbation de P1 (CODEOWNERS ou relecture).
   `@Authenticated()` (tout jeton valide, même sans rôle) est réservé aux routes qui ne concernent
   que l'utilisateur lui-même, comme `GET /api/v1/identity/me` ; même relecture.
5. **Portée** : `@Roles` contrôle le rôle ; « soi » et « son département » se vérifient dans le
   service avec `person_id` / `department_id` (voir [roles-et-permissions.md](roles-et-permissions.md)).
   Une ressource hors portée renvoie `404` si son existence est elle-même sensible, sinon `403`.
6. **Route inconnue** sous `/api/` : `404` au format d'erreur commun, jamais la page HTML de la coque.
7. Le `401` et le `403` utilisent les codes `AUTH_*` décrits dans [format-jwt.md](format-jwt.md#5-erreurs-dauthentification).
8. Caddy ne fait aucune autorisation et ne retire pas l'en-tête `Authorization` ; il ajoute
   `X-Request-Id` si absent (proposition faite à P3, pour la traçabilité).

## 4. Endpoints fournis par P1

| Méthode et chemin | Rôles | Rôle |
|---|---|---|
| `GET /api/v1/identity/me` | tout jeton valide, même sans rôle | renvoie `person_id`, `roles`, `department_id`, nom — utile à la coque et au débogage |
| `GET /api/v1/identity/health` | public | sonde |

## 5. Contrôle en revue

Chaque PR d'un module : toute nouvelle route figure dans le contrat OpenAPI avec ses rôles
(`x-roles: [teacher, department-head]` sur l'opération) et dans la matrice du README du module.
