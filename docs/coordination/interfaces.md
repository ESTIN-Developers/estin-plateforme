# Interfaces entre équipes

Tableau vivant des dépendances. Chaque équipe met à jour **ses propres lignes** ; une équipe qui a
besoin de quelque chose d'une autre ajoute une ligne avec le statut `Demandé`.

Statuts : `Demandé` → `Accepté` → `Brouillon publié` → `Stable (v1)`.

| Fournisseur | Consommateur(s) | Interface | Emplacement | Statut | Demande / remarques |
|---|---|---|---|---|---|
| P1 | Toutes | Liste des rôles et permissions de base | `platform/identity/` | Demandé | À valider en comité |
| P1 | P2, P3, toutes | Format du JWT (identifiant, rôles, département) | `platform/identity/` | Demandé | P2 et P3 en dépendent pour leurs contrats |
| P1 | Toutes | Comptes de test par rôle | `platform/identity/` | Demandé | |
| P1 | P3, toutes | Règles de nommage des routes derrière la passerelle | `platform/identity/` | Demandé | P3 en a besoin pour le gabarit |
| P2 | Stages, PFE, scolarité, EDT | Contrat OpenAPI du référentiel (lecture) | `platform/core-data/` | Demandé | |
| P2 | Toutes | Serveur de maquettes du référentiel | `platform/core-data/` | Demandé | |
| P2 | Toutes | Jeu de données fictives | `platform/core-data/` | Demandé | Identifiants cohérents avec les comptes de test P1 |
| P1 | Toutes | Bibliothèque NestJS de vérification des jetons (`@estin/identity-auth`) | `platform/identity/` | Demandé | |
| P3 | P1, P2, toutes | Espace de travail pnpm + Nx (configuration racine) | racine | Demandé | P1 et P2 en ont besoin pour brancher leurs paquets |
| P3 | Toutes | Gabarit de module (front + back) | `platform/shell/` | Demandé | |
| P3 | Toutes | Pipeline CI minimal | `.github/workflows/` | Demandé | |
| P3 | Toutes | Guide d'intégration d'un module | `platform/shell/` | Demandé | |
| Toutes | Toutes | Format d'erreur commun `{ code, message, detail }` | `platform/shell/` (schéma JSON) | Demandé | P3 publie le schéma, P1 et P2 l'utilisent |
