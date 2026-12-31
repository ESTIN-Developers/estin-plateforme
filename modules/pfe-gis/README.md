# PFE — équipe GIS (module `pfe-gis`)

**Gestion des projets de fin d'études, du sujet au rapport de soutenance.** Un espace pour chaque
rôle : l'étudiant trouve son sujet, l'enseignant choisit ses étudiants, la scolarité suit tout.

**[Ouvrir l'application en ligne](https://pfe-estin-production.up.railway.app)** : des comptes de
démonstration sont proposés sur la page de connexion.

| Catalogue des sujets (étudiant) | Vue d'ensemble (scolarité) |
|---|---|
| ![Catalogue : sujets en cartes, recherche, filtre et places restantes](docs/catalog.jpg) | ![Vue d'ensemble : étudiants affectés, étudiants sans sujet, sujets sans candidature](docs/overview.jpg) |

- **Identifiant** : `pfe-gis` (dossier `modules/pfe-gis/`, page `/pfe-gis`)
- **Équipe** : Aymene CHAABNA, Mohammed SEMAI, Abderrahmene GAOUAOU, Mohamedouelhadjaymen BENFERHAT
- **Technologies** : Go et Gin, React et Tailwind, SQLite

## Fonctionnalités

| Étape | Ce que fait l'application |
|---|---|
| **1. Proposer** | L'enseignant rédige un sujet, garde un brouillon et le soumet |
| **2. Valider** | La scolarité valide, demande des corrections ou refuse avec un motif |
| **3. Candidater** | L'étudiant cherche dans le catalogue, voit les places restantes et candidate à 3 sujets au plus |
| **4. Affecter** | L'enseignant accepte et affecte ; une seule affectation par étudiant, sans dépasser les places |
| **5. Déposer** | Autorisation, mémoire et rapport de plagiat en PDF, chaque version est conservée |
| **6. Soutenir** | Un jury de trois enseignants, une salle et un horaire ; les conflits sont bloqués et expliqués |

La scolarité dispose aussi d'une vue d'ensemble, d'un rapport des affectations avec export Excel et de
l'historique des actions.

**Confort d'utilisation** : mode clair et mode sombre, écrans adaptés au téléphone, navigation au
clavier.

## Rôles et pages

Le serveur vérifie le rôle à chaque appel. Une personne qui a plusieurs rôles choisit son espace à la
connexion.

| Rôle ESTIN (P1) | Espace | Pages de l'application |
|---|---|---|
| `student` | Étudiant | `/catalog`, `/student/applications`, `/student/pfe` |
| `teacher`, `department-head` | Enseignant | `/teacher/subjects`, `/teacher/students`, `/defenses` |
| `administration` | Scolarité | `/admin/review`, `/admin/overview`, `/admin/report`, `/admin/files`, `/admin/history`, `/defenses`, `/catalog` |

## Contenu

| Dossier | Rôle |
|---|---|
| `contracts/openapi.yaml` | Contrat de l'API de l'application ; un test vérifie qu'il décrit exactement les routes servies |
| `frontend/` | `@estin/pfe-gis-frontend` : entrée du menu et page de la coque qui affiche l'application |
| `app/backend/` | API et règles métier (Go, Gin), base SQLite, tests |
| `app/frontend/` | Écrans (React, Tailwind, Vite) |
| `app/Dockerfile` | Image unique : l'API et les écrans |

`app/` se construit seul, avec son `Dockerfile` ou les commandes ci-dessous ; il est exclu des paquets
pnpm dans `pnpm-workspace.yaml`.

## Démarrer en local

Avec Go 1.25 et Node 24, depuis la racine du dépôt :

```bash
# 1. L'application, avec une campagne de démonstration : http://localhost:8097
(cd modules/pfe-gis/app/frontend && npm ci && npm run build)
(cd modules/pfe-gis/app/backend && PORT=8097 go run .)

# 2. Dans un autre terminal, la coque avec cette application : http://localhost:3000/pfe-gis
NEXT_PUBLIC_PFE_GIS_URL=http://localhost:8097 pnpm dev
```

### Variables d'environnement

| Variable | Rôle | Défaut |
|---|---|---|
| `NEXT_PUBLIC_PFE_GIS_URL` | Coque : adresse de l'application affichée | l'application en ligne |
| `PORT` | Port HTTP de l'application | `8080` |
| `DB_PATH` | Base SQLite, créée au premier démarrage | `data/pfe.db` |
| `DEMO_DATA` | Remplir une base neuve avec une campagne fictive | `true` |
| `DEMO_ACCOUNTS` | Proposer les comptes de démonstration, sans mot de passe | `true` |
| `GOOGLE_CONFIG` | Liste des personnes et connexion Google : fichier ou contenu | `data/google.json` |
| `PLATFORM_ISSUER` | Realm Keycloak ; active la connexion par la plateforme | vide |
| `PLATFORM_CLIENT_ID` | Client OpenID Connect de l'application | `pfe-gis` |
| `SITE_URL` | Adresse publique de l'application | `http://localhost:<PORT>` |
| `STATIC_DIR` | Écrans construits à servir | `../frontend/dist` |

## Vérifier

```bash
pnpm nx run-many -t lint test build -p @estin/pfe-gis-frontend    # page de la coque
(cd modules/pfe-gis/app/backend && go vet ./... && go test ./...)  # application
```

Les tests Go couvrent les règles métier, l'API et la connexion ; ils ne demandent ni base ni service à
démarrer.

## Données

Les données de démonstration sont fictives (loi 18-07).
