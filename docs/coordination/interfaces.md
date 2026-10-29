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
| P2 | Stages, PFE, scolarité, EDT | Contrat OpenAPI du référentiel (lecture) | `platform/core-data/contracts/referentiel.openapi.yaml` | Brouillon publié | v0.1.0 ; modèle `platform/core-data/docs/modele-donnees.md` à valider en comité ; sécurité provisoire (bearer JWT générique) en attendant P1 |
| P2 | Toutes | Serveur de maquettes du référentiel | `platform/core-data/mock/` | Brouillon publié | Prism (port 4010) ou maquette alimentée par les données (port 4011), une commande, Node 20+ |
| P2 | Toutes, P1 | Jeu de données fictives et convention d'identifiants (`etu-0001`, `ens-0001`…) | `platform/core-data/data/`, `platform/core-data/docs/conventions-identifiants.md` | Brouillon publié | 106 étudiants, 24 enseignants ; comptes de test suggérés à P1 dans la convention ; ADR-0003 `Proposé` |
| P1 | Toutes | Bibliothèque NestJS de vérification des jetons (`@estin/identity-auth`) | `platform/identity/` | Demandé | |
| P3 | P1, P2, toutes | Espace de travail pnpm + Nx (configuration racine) | racine | Demandé | P1 et P2 en ont besoin pour brancher leurs paquets |
| P3 | Toutes | Gabarit de module (front + back) | `platform/shell/` | Demandé | |
| P3 | Toutes | Pipeline CI minimal | `.github/workflows/` | Demandé | |
| P3 | Toutes | Guide d'intégration d'un module | `platform/shell/` | Demandé | |
| Toutes | Toutes | Format d'erreur commun `{ code, message, detail }` | `platform/shell/` (schéma JSON) | Demandé | P3 publie le schéma, P1 et P2 l'utilisent |
| P1 | P2 | Identifiant de la personne dans le JWT (`sub` ou claim `personId` = `etu-NNNN` / `ens-NNNN`), rôles et département | `platform/identity/` | Demandé | Demande de P2 : relier un jeton à une fiche du référentiel (accès « sa propre fiche », minimisation des champs). P2 propose les rôles `student`, `teacher`, `administration`, `department_head` |
| P1 | P2 | Comptes de test alignés sur le jeu de données P2 | `platform/identity/` | Demandé | Demande de P2 : utiliser les identifiants de `platform/core-data/docs/conventions-identifiants.md` (ex. `etu-0083`, `ens-0009`) ; préfixe `adm-` réservé aux personnels administratifs |
| P3 | P2 | Inclusion du paquet `@estin/core-data-contracts` (`platform/core-data/package.json`) dans l'espace de travail pnpm + Nx | racine | Demandé | Demande de P2 ; le paquet n'a aucune dépendance (scripts `npx`) |
| P3 | P2 | Schéma JSON du format d'erreur commun | `platform/shell/` | Demandé | Demande de P2 : le contrat du référentiel en contient une copie locale (`components/schemas/Error`), remplacée par une référence dès publication |
