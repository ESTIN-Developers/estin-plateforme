# Cadre de travail — Équipes Architecture

Version de référence : document « Cadre de travail — Équipes Architecture (Plateforme intégrée ESTIN) »,
27 octobre 2026, @dalil. Ce fichier en est le résumé normatif ; en cas de doute, le document original fait foi.

## Mission

La réussite des équipes plateforme se mesure à une seule question :
**les équipes métier peuvent-elles développer et livrer sans être bloquées ?**

Quatre engagements :

1. Fournir un socle : authentification unique, données de référence partagées, coque applicative,
   chaîne de déploiement.
2. Publier des contrats stables dès le Sprint 0, pour que les équipes métier travaillent sur des
   maquettes d'API sans attendre.
3. Imposer des standards communs et les faire respecter par la revue de code.
4. Intégrer en continu les modules métier sur un environnement commun de recette (staging).

## Les trois équipes plateforme

Chaque équipe possède un périmètre exclusif : personne d'autre n'y écrit sans Pull Request validée par elle.

| Équipe | Périmètre | Clients principaux |
|---|---|---|
| P1 — Identité et accès | SSO, rôles et permissions, passerelle d'API | Toutes les équipes |
| P2 — Noyau de données | Référentiels (étudiants, enseignants, départements, promotions, années, salles), notifications, fichiers | Stages, PFE, scolarité, emploi du temps |
| P3 — Coque et DevOps | Application hôte, design system, gabarit de module, CI/CD, environnements | Toutes les équipes |

## Rôles transverses

- **Architecte en chef / chef d'orchestre** : arbitre les décisions d'architecture et valide les ADR.
- **Comité d'architecture** : un représentant par équipe plateforme et un par domaine métier.
- **Référent de domaine** : un étudiant par domaine métier, interlocuteur unique des équipes plateforme.

## Principes imposés

Toute requête traverse la coque puis la passerelle ; les modules ne lisent les données de référence que via l'API du noyau.

1. Le contrat avant le code : chaque API est décrite en OpenAPI et validée avant d'être développée.
2. Frontières strictes : un module n'accède jamais au code ni aux tables d'un autre ; il passe par son API publique.
3. Sécurité par défaut : tout endpoint est fermé tant qu'un rôle n'y est pas explicitement autorisé.
4. Une seule source de vérité : étudiants, enseignants et promotions n'existent que dans le noyau.
5. Décisions traçables : tout choix structurant fait l'objet d'un ADR validé par le comité.

Microservices exclus cette année.

## Livrables du Sprint 0 (premier jalon évalué)

À la fin du Sprint 0, chaque équipe métier doit pouvoir **cloner un gabarit, s'authentifier sur un faux
serveur et appeler des API simulées**.

| Équipe | Livrables |
|---|---|
| P1 | Rôles et permissions de base validés par le comité ; format du JWT documenté (identifiant, rôles, département) ; comptes de test par rôle ; règles de nommage des routes derrière la passerelle |
| P2 | Modèle des données de référence (diagramme de classes) ; contrat OpenAPI du référentiel (lecture étudiants, enseignants, promotions, salles) ; serveur de maquettes ; jeu de données fictives réaliste |
| P3 | Monorepo initialisé ; gabarit de module front et back avec « Hello module » ; CI minimale (lint, tests, build) à chaque PR ; guide d'intégration d'un module ; premiers composants du design system |

**Règle de stabilité** : après le Sprint 0, un contrat publié ne change plus sans préavis. Toute
modification cassante passe par `/v2` et une annonce au Scrum of Scrums au moins un sprint à l'avance.

## Standards communs

| Domaine | Standard |
|---|---|
| Dépôt | Monorepo ; `modules/<module>` ; `platform/` réservé à P1–P3 |
| Branches | `main` protégée ; une branche par fonctionnalité ; fusion par PR uniquement |
| Revue | 1 approbation ; 2 si la PR touche `platform/` (dont une de l'équipe propriétaire) |
| Commits | Conventional Commits |
| API | REST, `/api/v1/<module>/…`, JSON, contrat OpenAPI avant développement |
| Erreurs | Format unique `{ code, message, detail }` |
| Sécurité | Jeton et rôle vérifiés à chaque appel ; aucun secret dans le code ; validation des entrées |
| Base de données | PostgreSQL ; un schéma par module ; pas de lecture des tables d'un autre module |
| Interface | Composants du design system uniquement ; en français |
| Tests | Unitaires sur la logique métier ; au moins un test d'intégration par endpoint |
| Documentation | README par module ; ADR (une page par décision) |
| Données | Fictives uniquement (loi 18-07) |

Stack retenue : voir [ADR-0002](adr/0002-stack-technique.md) (TypeScript, NestJS, Next.js, pnpm + Nx, PostgreSQL + Prisma, Keycloak).

## Definition of Done commune

- Fusionné dans `main` via une PR approuvée
- CI verte (lint, tests, build)
- Contrat OpenAPI à jour et conforme au code
- Accès protégés par le bon rôle
- Déployé et démontrable sur staging
- Aucune régression (tests d'intégration verts)
- Documentation à jour (README, ADR si décision)
- Acceptée par le PO en Sprint Review

DoD supplémentaire des équipes plateforme : note de version + exemple d'utilisation pour les équipes métier.

## Circuit d'une demande métier

1. L'équipe métier ouvre un ticket `platform-request` (besoin, urgence, équipes concernées).
2. Le référent de domaine confirme et regroupe les demandes similaires.
3. Le PO de l'équipe plateforme concernée priorise au Sprint Planning suivant.
4. En attendant, l'équipe plateforme fournit un contournement (mock, donnée de test) **sous 48 h**.

Chaque équipe plateforme tient une permanence hebdomadaire (« office hours »).

## Événements

| Événement | Fréquence | Participants |
|---|---|---|
| Sprint | 2 semaines, calendrier commun | Toutes les équipes |
| Daily Scrum | Chaque séance, 15 min | Chaque équipe |
| Scrum of Scrums | Hebdomadaire, 30 min | Un représentant par équipe |
| Comité d'architecture | Hebdomadaire, 30 min | P1, P2, P3, référents, chef d'orchestre |
| Sprint Review intégrée | Fin de sprint | Toutes les équipes, démo sur staging |
| Rétrospective | Fin de sprint | Chaque équipe |

## Évaluation des équipes plateforme

| Critère | Poids |
|---|---|
| Livrables du Sprint 0 | 20 % |
| Qualité et stabilité du socle | 20 % |
| Satisfaction des équipes métier | 20 % |
| Délai de traitement des `platform-request` | 10 % |
| Documentation et ADR | 10 % |
| Pratique de Scrum | 10 % |
| Contribution individuelle | 10 % |

Note individuelle modulable de ±20 % autour de la note d'équipe.
