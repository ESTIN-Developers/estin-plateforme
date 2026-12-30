# Traçabilité des user stories

Chaque règle et chaque scénario des Livrables Sprint 2 (S2), complétés par les critères du Sprint 1 (S1)
pour US12, US13 et US18. État vérifié le 27/12/2026.

- **Fait** : codé et couvert par un test qui passe. **Partiel** : il manque une partie, expliquée.
  **Plateforme** : assuré par P1, hors du module. **Non fait** : absent.
- **Code** : chemins sous `backend/src/` et `frontend/src/`.
- **Tests** : `x.db` = `backend/src/**/x.db.spec.ts` (vraie base) ; `pages`, `members-page`,
  `label-card`, `module` = `frontend/src/**` ; `e2e` = `frontend/e2e/parcours.e2e.ts`, joué dans Chromium.
- Le renvoi « C… » ou « D… » vise un conflit ou une décision de [plan.md](plan.md).

## Bilan

| US | Priorité | État | Ce qui manque |
|---|---|---|---|
| US01 Connexion | Must | **Partiel** | Connexions réussies et échouées non journalisées (P1) |
| US02 Rôles et permissions | Must | **Fait** | Création du compte lui-même : plateforme (C2) |
| US03 Journal des actions | Should | **Fait** | |
| US04 Enregistrer un matériel | Must | **Fait** | |
| US05 Rechercher et filtrer | Must | **Fait** | |
| US06 QR code et étiquette | Should | **Fait** | Scan avec un vrai téléphone : adresse réseau à admettre par P1 |
| US07 Historique des mouvements | Must | **Fait** | |
| US08 Inventaire des composants | Must | **Fait** | |
| US09 Emprunter et retourner | Must | **Fait** | |
| US10 Alerte de stock faible | Should | **Fait** | |
| US11 Signaler une anomalie | Should | **Fait** | |
| US12 Suivi des pannes | Should | **Fait** | |
| US13 Maintenance préventive | Could | **Fait** | |
| US14 Déclarer un besoin | Must | **Fait** | |
| US15 Valider ou refuser | Must | **Fait** | |
| US16 Suivre ma demande | Must | **Fait** | |
| US17 Interface, ordinateur et mobile | Should | **Partiel** | Firefox et Edge non essayés ; en-tête de la coque trop large sur téléphone (P3) |
| US18 Sauvegarde | Should | **Partiel** | Planification à installer sur le serveur |

## US01 – Connexion

| Critère | Code | Test | État |
|---|---|---|---|
| Champs obligatoires, mot de passe masqué et haché, compte désactivé refusé | Keycloak (P1) | ceux de P1 | Plateforme |
| Message unique si les identifiants sont faux | Keycloak (P1), texte différent de S2 (C4) | ceux de P1 | Plateforme |
| Un compte valide ouvre une session et arrive sur l'accueil de son rôle | `pages/home-page.tsx`, `dashboard/` | `maintenance.db` « le tableau de bord ne donne que les blocs du rôle » ; `pages` « montre les blocs du rôle » ; `e2e` administration | Fait : l'accueil par rôle est celui du module, `/materiel` |
| Une personne sans adhésion est refusée clairement | `lab/lab-role.guard.ts`, `lab/lab-frame.tsx` | `members.db` « 403 clair sans adhésion » ; `e2e` connexion | Fait |
| Chaque connexion réussie ou échouée est journalisée | — | — | **Non fait** : le realm ne l'enregistre pas (C3), demandé à P1. Le module trace l'accès au module (D3) : `members.db` « ne trace qu'un accès par demi-heure » |

## US02 – Rôles et permissions

| Critère | Code | Test | État |
|---|---|---|---|
| Créer un compte, identifiant unique | Écran « Comptes » de P1 | ceux de P1 | Plateforme (C2) |
| Un rôle parmi les cinq, droits aussitôt appliqués | `members/`, `pages/members-page.tsx` | `members.db` « ajoute un membre actif avec les droits de son rôle », « applique aussitôt un changement de rôle » ; `members-page` | Fait |
| Désactivé, jamais supprimé ; toujours un administrateur | `members/members.service.ts` | `members.db` « garde toujours un administrateur actif, même avec deux retraits simultanés » | Fait |
| Permissions vérifiées côté serveur | `lab/lab-roles.ts`, `lab/lab-role.guard.ts` | `contract` « annonce exactement les rôles appliqués par les deux guards » ; `*.db` « refuse à chaque rôle ce que la matrice lui interdit » | Fait |
| Action interdite à un invité : refus explicite | idem | `equipment.db` « refuse l'écriture… aux autres rôles » ; `pages` « ne montre à un invité que la fiche » | Fait |
| Changement de rôle journalisé | `members/`, `journal/` | `members.db` « …et les journalise » ; `e2e` administration | Fait |

## US03 – Journal des actions

| Critère | Code | Test | État |
|---|---|---|---|
| Date, utilisateur, action, objet | `journal/`, `pages/journal-page.tsx` | `journal.db`, `e2e` administration | Fait |
| Filtres par utilisateur, période et type | idem | `journal.db` « filtre par utilisateur, période… » ; `pages` « filtre le journal… » | Fait |
| Réservé à l'administrateur, refus tracés | `lab/refusal.interceptor.ts` | `journal.db` « est réservé à l'administrateur… » | Fait |
| Aucune modification ni suppression | déclencheur `refuse_change()` de la migration | `journal.db` « refuse toute modification, même par une requête SQL directe » | Fait |

## US04 – Enregistrer un matériel

| Critère | Code | Test | État |
|---|---|---|---|
| Champs obligatoires et facultatifs | `equipment/`, `components/equipment-fields.tsx` | `equipment.db` « contrôle les champs obligatoires, la date et les listes » | Fait |
| Référence unique (casse comprise), champ signalé | index unique, `equipment.service.ts` | `equipment.db` « bloque une référence en double » ; `pages` « signale une référence en double… » ; `e2e` matériel | Fait |
| Date d'acquisition pas dans le futur | `common/validation.ts` | `validation` « refuse un jour impossible ou futur » | Fait |
| Cinq états | `prisma/schema.prisma` | `equipment.db`, `equipment-rules` | Fait |
| Apparaît dans la liste et sur sa fiche | `pages/equipment-list-page.tsx` | `equipment.db` « enregistre un matériel, qui apparaît… » ; `e2e` matériel | Fait |
| Champ manquant : message sous le champ, saisie gardée | `ui/` (`Form`) | `members-page` « montre les erreurs sous les champs, garde la saisie » ; `pages` | Fait |

## US05 – Rechercher et filtrer

| Critère | Code | Test | État |
|---|---|---|---|
| Recherche désignation et référence, sans casse | `equipment.service.ts` | `equipment.db` « combine recherche et filtres, sans tenir compte de la casse » | Fait |
| Cinq filtres combinables | `components/filters.tsx` | idem ; `pages` « combine les filtres et revient à la première page » | Fait |
| 20 résultats par page | `common/pagination.ts` | `equipment.db` « donne 20 résultats par page » | Fait |
| « Aucun matériel trouvé » et réinitialisation | `pages/equipment-list-page.tsx` | `pages` « propose de réinitialiser quand rien ne correspond » | Fait |

## US06 – QR code et étiquette

| Critère | Code | Test | État |
|---|---|---|---|
| QR code = adresse de la fiche, inchangé après modification | `equipment.service.ts` | `equipment.db` « l'étiquette porte l'adresse de la fiche, inchangée après modification » | Fait |
| Étiquette : QR code, référence, désignation | `components/label-card.tsx` | `label-card` ; essai manuel : page de 62 × 40 mm imprimée en PDF, QR code relu par un décodeur | Fait |
| Téléchargement et impression | idem | idem ; `e2e` matériel | Fait |
| Scan sans session : connexion, puis fiche | `lab/lab-frame.tsx` | `e2e` scan (l'adresse du QR code est ouverte, sans téléphone) | Fait |

## US07 – Historique des mouvements

| Critère | Code | Test | État |
|---|---|---|---|
| Entrée automatique à tout changement d'utilisateur ou de lieu | `equipment/equipment-rules.ts` | `equipment-rules` (7 cas) ; `equipment.db` « affectation, déplacement et retour créent des entrées » | Fait |
| Date, type, utilisateur, auteur ; plus récent en premier | `pages/equipment-page.tsx` | `equipment.db` (même test) | Fait |
| Affecter un matériel disponible le met « en service » | `equipment-rules.ts` | `equipment-rules` « affecte un matériel disponible… » ; `e2e` matériel | Fait |
| Aucune modification possible | déclencheur de la migration | `equipment.db` ; `pages` « …l'historique en lecture seule » | Fait |

## US08 – Inventaire des composants

| Critère | Code | Test | État |
|---|---|---|---|
| Nom, type, quantité, emplacement, dates d'entrée et de sortie | `components/components.service.ts` | `components.db` « ajoute un composant avec sa date d'entrée » | Fait |
| Quantité entière ≥ 0, -5 refusé | validation et contrainte `CHECK` | `components.db` « refuse une quantité négative ou décimale » ; `schema.db` | Fait |
| Filtres type, emplacement, stock faible | `pages/components-page.tsx` | `components.db` « filtre par nom, type, emplacement et stock faible » ; `pages` | Fait |

## US09 – Emprunter et retourner

| Critère | Code | Test | État |
|---|---|---|---|
| 12 en stock, emprunt de 2 : reste 10 ; retour de 2 : emprunt clos | `components/loans.service.ts` | `components.db` « emprunter 2 cartes sur 12 laisse 10 en stock… » ; `e2e` composants | Fait |
| Emprunt supérieur au stock refusé, stock inchangé | verrou de ligne | `components.db` « refuse un emprunt supérieur au stock » et « 20 emprunts simultanés… : 10 passent » ; `pages` | Fait |
| Jamais plus rendu qu'emprunté | verrou de ligne | `components.db` « on ne rend jamais plus… », « 10 retours simultanés… » | Fait |
| Utilisateur et date de chaque opération | tables `loans`, `loan_returns`, `stock_movements` | `components.db`, dont D4 (retour enregistré par un responsable, auteur gardé) | Fait |

## US10 – Alerte de stock faible

| Critère | Code | Test | État |
|---|---|---|---|
| Seuil par composant, alerte si quantité ≤ seuil | `components/components.service.ts` | `components.db` « relever le seuil déclenche l'alerte… » | Fait |
| Une seule alerte tant que le stock reste faible | table `stock_alerts` | `components.db` « une seule alerte…, réarmée au-dessus du seuil » | Fait |
| Marqué « Stock faible », responsable prévenu, liste visible | `components/badges.tsx`, `notifications/`, accueil | `components.db` ; `pages` « limite la liste aux stocks faibles » | Fait |

## US11 – Signaler une anomalie

| Critère | Code | Test | État |
|---|---|---|---|
| Équipement et description obligatoires | `maintenance/anomalies.service.ts` | `maintenance.db` « équipement et description sont obligatoires » | Fait |
| Date et auteur automatiques, statut « signalée », responsable prévenu | idem, `notifications/` | `maintenance.db` « signaler crée une anomalie… » ; `e2e` maintenance | Fait |
| Depuis la fiche d'un matériel | `pages/maintenance-page.tsx` | `pages` « préremplit l'équipement quand on vient de sa fiche » | Fait |

## US12 – Suivi des pannes (S1)

| Critère | Code | Test | État |
|---|---|---|---|
| Intervention : type, date, description, intervenant (C11) | `maintenance/maintenance.service.ts` | `maintenance.db` « une intervention a type, date… et figure sur la fiche » | Fait |
| L'état de l'équipement suit (D2) | `maintenance/anomalies.service.ts` | `maintenance.db` « garde l'équipement en panne tant qu'une autre anomalie est en cours » ; `equipment-rules` ; `e2e` maintenance | Fait |
| Historique sur la fiche | `components/intervention-list.tsx` | `maintenance.db` ; `e2e` maintenance | Fait |

## US13 – Maintenance préventive (S1)

| Critère | Code | Test | État |
|---|---|---|---|
| Date prévue et périodicité | `maintenance/maintenance-rules.ts` | `maintenance-rules` (fins de mois, années bissextiles) | Fait |
| Rappel avant l'échéance | `maintenance/reminder.scheduler.ts` (chaque heure) | `maintenance.db` « planifie, rappelle une seule fois avant l'échéance… » | Fait |
| Marquée comme effectuée, suivante programmée | `pages/preventive-page.tsx` | idem ; `pages` « marque une échéance comme effectuée… » | Fait |

## US14 – Déclarer un besoin

| Critère | Code | Test | État |
|---|---|---|---|
| Trois types (C5) ; type, désignation, quantité ≥ 1, justification | `requests/`, `pages/requests-page.tsx` | `requests.db` « bloque un formulaire incomplet et signale chaque champ » | Fait |
| Créée « En attente » | `requests/requests.service.ts` | `requests.db` « crée une demande "En attente"… » ; `e2e` demande | Fait |
| Justification vide : envoi bloqué, champ signalé | `ui/` (`Form`) | `pages` « signale une justification vide et n'enregistre pas » | Fait |

## US15 – Valider ou refuser

| Critère | Code | Test | État |
|---|---|---|---|
| Liste des demandes en attente | `pages/requests-page.tsx` | `requests.db` ; `e2e` demande | Fait |
| Seuls responsable et administrateur décident (D5 : aussi pour leur propre demande) | `lab/lab-roles.ts` | `requests.db` « refuse à chaque rôle… », D5 ; `pages` « ne propose aucune décision au demandeur » | Fait |
| Motif obligatoire au refus (C6) | `requests.service.ts` | `requests.db` « un refus sans motif n'est pas enregistré » ; `pages` | Fait |
| Pas de seconde décision | verrou de ligne | `requests.db` « de deux décisions simultanées, une seule est enregistrée » | Fait |
| Demandeur prévenu | `notifications/` | `requests.db` « valider change le statut et prévient le demandeur » ; `e2e` demande | Fait |

## US16 – Suivre ma demande

| Critère | Code | Test | État |
|---|---|---|---|
| Cycle En attente → Validée → En cours → Livrée, ou Refusée | `requests.service.ts` | `requests.db` « seules les transitions du cycle passent » | Fait |
| Chaque changement daté et conservé | table `request_events`, ajout seul | `requests.db` | Fait |
| Le demandeur ne voit que ses demandes, avec la date de chaque étape | `components/request-steps.tsx` | `requests.db` « le demandeur voit ses seules demandes… » ; `pages` « montre la date de chaque étape » | Fait |
| Demande livrée ajoutée à l'inventaire (Mission) | `requests.service.ts` (`integration`) | `requests.db` « livraison : … » (3 tests) ; `e2e` demande | Fait |

## US17 – Interface française, ordinateur et mobile

| Critère | Code | Test | État |
|---|---|---|---|
| Textes en français, séparés du code | `i18n/fr.ts` | relecture ; types vérifiés à la compilation | Fait |
| Menu replié et tableaux en cartes sur mobile | `lab/lab-frame.tsx`, `ui/list.tsx` | `e2e` mobile | Fait pour le module (C8, C10) ; le menu de la coque reste déplié (P3) |
| 390 px sans défilement horizontal | `ui/ui.module.css` | `e2e` mobile, 18 écrans, en-tête de la coque neutralisé | **Partiel** : la coque dépasse de 103 px sur toute la plateforme, demandé à P3 |
| Dates jj/mm/aaaa | `format.ts` | `module` « écrit les dates jj/mm/aaaa, au fuseau d'Alger » | Fait |
| Chrome, Firefox, Edge | — | `e2e` dans Chromium seulement | **Partiel** : Firefox et Edge à essayer à la main |

## US18 – Sauvegarde (S1)

| Critère | Code | Test | État |
|---|---|---|---|
| Sauvegarde automatique planifiée | `tools/backup.mjs` | `tools/backup.test.mjs` | **Partiel** : script testé, planification à installer (README, C12) |
| Restauration testée | `tools/restore.mjs` | `tools/backup.test.mjs` « sauvegarde, essai, perte de données, restauration identique », « un fichier abîmé est refusé… » | Fait |
| L'administrateur voit la date de la dernière sauvegarde | `dashboard/`, `pages/home-page.tsx` | `maintenance.db` « montre à l'administrateur la date… » | Fait |
