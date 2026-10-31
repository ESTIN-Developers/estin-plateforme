# Rôles des repreneurs et synchronisation avec les équipes métier

Complète le [cadre de travail](../cadre-de-travail.md) (règles, événements, Definition of Done) et
[orchestration.md](../coordination/orchestration.md) (qui décide quoi). Ce document dit **qui tient
quel rôle après la passation** et **comment l'architecture reste synchronisée avec la vingtaine
d'équipes de développement métier**.

## 1. Deux familles de rôles

| Famille | Rôle | Effectif conseillé | Responsabilité principale |
|---|---|---|---|
| **Architecture** | Équipes plateforme P1, P2, P3 | Une équipe Scrum chacune | Le socle technique : code, contrats, CI, environnements |
| | Architecte en chef (délégué du chef d'orchestre) | 1 étudiant | Anime le comité, garde la cohérence d'ensemble, prépare les ADR à valider |
| **Fonctionnel** | PO de chaque équipe plateforme | 1 par équipe P1–P3 | Backlog de l'équipe, priorisation des `platform-request` |
| | Référents de domaine | 1 par domaine métier | Porte-parole du domaine auprès du socle, regroupe ses besoins |
| | Analyste fonctionnel transverse | 1 à 2 étudiants | Cartographie des besoins entre domaines, données de référence partagées, parcours utilisateurs de bout en bout |

Le chef d'orchestre (@dalil) délègue l'exécution, pas les décisions importantes : **toute décision
importante lui est soumise et ne s'applique qu'après son accord écrit** (ADR, dérogation aux principes,
nouvelle brique, changement cassant ou passage en v1 d'un contrat, modèle de sécurité, modèle des
données de référence, structure du dépôt et CI/CD, périmètres des équipes, cadre de travail). Liste
complète et circuit de soumission : [passation officielle (PDF)](passation-officielle-architecture.pdf),
sections 4 et 5.

## 2. Qui décide quoi après la passation

| Sujet | Décide | Consulte | Informe |
|---|---|---|---|
| Conception interne d'une équipe plateforme | L'équipe | — | Note de version |
| Nouveau contrat ou ajout non cassant | Équipe propriétaire | Référents concernés | Scrum of Scrums |
| Modification cassante, nouvelle brique, désaccord | Chef d'orchestre, sur avis du comité | Équipes touchées | Tous (ADR) |
| Validation d'un ADR | Chef d'orchestre, sur avis du comité | Architecte en chef | Tous |
| Priorité d'une `platform-request` | PO de l'équipe plateforme | Référent de domaine | Ticket |
| Besoin commun à plusieurs domaines (ex. une donnée de référence en plus) | Analyste transverse + PO P2 | Référents | Comité si cela change le modèle |
| Contrat d'un module métier | L'équipe métier | Architecte en chef (relecture de forme), P2 si elle lit le référentiel | Référent |

## 3. Les points de synchronisation

| Rendez-vous | Quand | Qui | Ce qui en sort |
|---|---|---|---|
| Scrum of Scrums | Chaque semaine, 30 min | Un représentant par équipe plateforme + chaque référent de domaine | Entrée dans le [journal](../coordination/journal-scrum-of-scrums.md) : livré, prochain, blocages et qui les lève |
| Comité d'architecture | Chaque semaine, 30 min | Architecte en chef, P1, P2, P3, référents, chef d'orchestre si un ADR est à valider | ADR tranchés, contrats validés |
| Permanence (« office hours ») | Chaque semaine, par équipe plateforme | Équipes métier qui en ont besoin | Questions réglées sans ticket, ou ticket `platform-request` ouvert |
| Revue de contrat | Avant tout développement d'API | Équipe métier + architecte en chef (+ P2 si référentiel) | Contrat OpenAPI validé et publié dans `modules/<module>/contracts/` |
| Sprint Review intégrée | Fin de sprint | Toutes les équipes | Démo sur staging, retours aux PO |

Règle simple pour le Scrum of Scrums : un blocage annoncé repart **avec un nom et une date**. Un
blocage de plus de 48 h sans contournement remonte au chef d'orchestre.

## 4. Accueillir une équipe métier

Une séance de 1 h 30, animée par P3 avec un membre de P1 et de P2 :

1. **Pourquoi un socle** (10 min) : les quatre engagements et les cinq principes du cadre de travail.
2. **Poste et module** (30 min) : chaque équipe suit le
   [guide d'intégration](../../platform/shell/docs/guide-integration-module.md) jusqu'à voir son
   module dans la coque et la CI verte.
3. **Qui appelle ?** (15 min, P1) : comptes de test, rôles, `@Roles(...)`, « fermé par défaut ».
4. **Données de référence** (15 min, P2) : on stocke des identifiants (`etu-0083`), on relit le reste
   via `/api/v1/core-data/…` ; maquette Prism ; types `@estin/core-data-contracts`.
5. **Demander quelque chose au socle** (10 min) : ticket `platform-request`, référent, délai de 48 h.
6. **Rendez-vous** (10 min) : Scrum of Scrums, permanences, revue de contrat.

À la sortie, l'équipe a : son module créé, son référent identifié, la date de sa revue de contrat.

## 5. Recueillir et suivre les besoins des domaines

Le référent de domaine tient à jour, dans le README de son module, un tableau des besoins envers le socle :

| Besoin | Équipe plateforme | Ticket | Contournement en attendant | État |
|---|---|---|---|---|
| Lister les étudiants de 3CS d'un département | P2 | #… | Filtre `level` + `departmentId` de la maquette | Disponible |
| Rôle « encadrant de stage » | P1 | #… | Rôle `teacher` | Demandé |

L'analyste transverse relit ces tableaux chaque semaine pour repérer les besoins communs à plusieurs
domaines (même donnée, même rôle, même composant) et les porter **une seule fois** au comité ou à
l'équipe plateforme concernée.

## 6. Garder les contrats synchronisés

- **Le contrat avant le code**, côté plateforme comme côté métier : pas de développement d'API sans
  contrat OpenAPI relu.
- Les équipes métier développent contre les **maquettes** (référentiel P2 sur le port 4010, faux
  Keycloak de P1) : elles n'attendent jamais l'implémentation réelle.
- Tout changement d'un contrat plateforme est annoncé au Scrum of Scrums et décrit dans la note de
  version de l'équipe, **avec un exemple d'utilisation**. Un changement cassant passe par `/v2` et
  un préavis d'un sprint.
- Les accords entre équipes plateforme se notent dans [interfaces.md](../coordination/interfaces.md) ;
  les besoins d'un domaine passent par un ticket `platform-request`, pas par ce fichier.

## 7. Indicateurs à suivre

Revus au Scrum of Scrums, à partir des tickets et des PR :

| Indicateur | Cible |
|---|---|
| Équipes métier bloquées depuis plus de 48 h sans contournement | 0 |
| Délai médian de contournement d'une `platform-request` | ≤ 48 h |
| Modules dont le contrat OpenAPI est publié | Tous avant leur premier endpoint |
| ADR en statut `Proposé` depuis plus d'un sprint | 0 |
| CI de `main` | Verte |

Ces indicateurs recoupent les critères d'évaluation des équipes plateforme (satisfaction des équipes
métier, délai de traitement des `platform-request`, documentation et ADR).
