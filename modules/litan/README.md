# Matériel LITAN (module `litan`)

- **Identifiant** : `litan` (dossier `modules/litan/`, API `/api/v1/litan/…`, pages `/litan/…`)
- **Libellé dans la coque** : `Matériel LITAN`
- **Équipe** : LOTA GROUP (`@estin-plateforme/litan` dans `.github/CODEOWNERS`)
- **Nature** : module métier de la plateforme ESTIN (ADR-0002), composé de `LitanModule`
  (`@estin/litan-backend`) branché dans `platform/shell/api` et `litanModule`
  (`@estin/litan-frontend`) branché dans `platform/shell/web`.
- **Dépendances socle** : P1 (`@estin/identity-auth`, `@estin/identity-web`), P2 (`CORE_DATA_URL`,
  `@estin/core-data-contracts`), P3 (`@estin/shell-ui`, `@estin/shell-nest`, `@estin/shell-errors`).
- **Schéma PostgreSQL** : `litan` (13 tables, isolé, aucune donnée personnelle copiée — loi 18-07).

Gestion du matériel du laboratoire LITAN : inventaire, catégories/emplacements/fournisseurs/équipes,
stock de composants avec seuils d'alerte, emprunts avec validation par responsable d'équipe,
maintenance corrective et préventive, étiquettes QR code, demandes internes, exports Excel/PDF et
journal d'audit en ajout seul.

## Démarrer en local

Depuis la racine du dépôt :

```bash
# 1. Démarrer PostgreSQL et Keycloak (socle P3/P1)
docker compose -f platform/shell/infra/docker-compose.yml up -d postgres keycloak

# 2. Référentiel fictif P2 (noms des personnes, salles, départements)
node platform/core-data/mock/server.mjs

# 3. Appliquer la migration du schéma `litan` et le jeu de démonstration (loi 18-07)
pnpm --filter @estin/litan-backend db:migrate
pnpm --filter @estin/litan-backend db:seed

# 4. Lancer la coque (http://localhost:3000/litan) et l'API hôte (http://localhost:3333/api/v1/litan)
CORE_DATA_URL=http://localhost:4011 IDENTITY_SESSION_SECRET="$(openssl rand -base64 32)" pnpm dev
```

### Variables d'environnement

| Variable | Rôle | Défaut |
|---|---|---|
| `LITAN_DATABASE_URL` | Base PostgreSQL du module (schéma `litan`) | `postgresql://estin:estin-dev@localhost:5432/estin?schema=litan` |
| `CORE_DATA_URL` | API du référentiel P2 | `http://localhost:4010` |
| `SHELL_BASE_URL` | URL publique de la coque utilisée dans les QR codes | `http://localhost:3000` |

## Correspondance des rôles

Les rôles Keycloak P1 déterminent l'accès aux routes et le rôle LITAN par défaut (modifiable par un
administrateur dans `/litan/membres`, table `litan.lab_members`) :

| Rôle ESTIN (P1) | Rôle LITAN par défaut | Droits principaux |
|---|---|---|
| `administration` | `ADMIN` | Accès complet : inventaire, stock, maintenance, plans préventifs, référentiels, membres, journal, exports, QR |
| `department-head` | `TEAM_LEAD` | Validation/refus/retour des emprunts de son équipe, transition des demandes |
| `teacher` | `MEMBER` | Catalogue, historique, demandes d'emprunt, signalement de panne, demandes internes |
| `student` | `ASSOCIATE` | Mêmes droits opérationnels que `MEMBER` |

## Pages (`/litan`)

Source de vérité : [`contracts/pages.json`](contracts/pages.json).

| Route | Titre | Rôles |
|---|---|---|
| `/litan` | Matériel LITAN (tableau de bord) | tous |
| `/litan/catalogue` | Catalogue du matériel | tous |
| `/litan/materiel/nouveau` | Enregistrer un matériel | `administration` |
| `/litan/materiel/:id` | Fiche matériel (emprunt, panne, affectation, historique, QR) | tous |
| `/litan/composants` | Stock des composants | tous |
| `/litan/emprunts` | Emprunts de matériel | tous |
| `/litan/maintenance` | Maintenance et interventions | tous |
| `/litan/demandes` | Demandes internes | tous |
| `/litan/referentiels` | Référentiels LITAN | `administration` |
| `/litan/membres` | Membres et équipes du laboratoire | `administration` |
| `/litan/journal` | Journal d'audit LITAN | `administration` |

## Commandes de vérification

```bash
pnpm nx run-many -t lint test build -p @estin/litan-backend @estin/litan-frontend
pnpm --filter @estin/litan-backend prisma:validate
```
