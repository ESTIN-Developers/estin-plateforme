# Rapport du Sprint 3 - P2 Noyau de données, lot 1

- **Date** : 22 décembre 2026
- **Branche** : `feature/sprint3-p2-lot1` (PR #50 vers `main`)
- **Branche P3** : `feature/sprint3-p2-integration-p3` (PR #51, brouillon)
- **Preuves détaillées** : `docs/preuves-sprint3.md`

## 1. Objectif du lot 1

Finaliser le contrat v1.0.0 du noyau de données, intégrer l'import CSV des étudiants (lot 2), préparer le branchement dans l'hôte (P3), et documenter la livraison.

## 2. Ce qui est livré

| Élément | Statut | Référence |
|---|---|---|
| Contrat v1.0.0 (12 lectures v0.2.0 inchangées, écritures du lot 1, import CSV) | Livré | `contracts/source/referentiel.openapi.yaml` |
| Notifications retirées du contrat (non implémentées) ; fichiers réintégrés et implémentés par le lot #31 (PR #54) | Livré | commit `bd10e59`, PR #54 |
| Import CSV des étudiants intégré (version de l'équipe 2) | Livré | merge `fd83131` |
| Démonstration rejouée deux fois, dont l'import | Livré | commit `562bde6` (correction de `dryRun=true`) |
| Documentation : notes de version, procédure de migrations, README, ligne de coordination P2 | Livré | commit `fbeeaee` |
| Preuves (tests, import 1 000 lignes, EXPLAIN ANALYZE) | Livré | `docs/preuves-sprint3.md` |
| Module et image Docker pour l'hôte | Livré côté P2 | branche `feature/sprint3-p2-integration-p3` |

## 3. Résultats mesurés

- **Contrat** : 0 erreur, 0 avertissement ; 30 tests de contrat verts.
- **API** : 146 tests verts sur 6 fichiers ; lint et build verts.
- **Démonstration** : deux exécutions complètes, sans erreur.
- **Import de 1 000 lignes** : environ 1,5 s (seuil 10 s).
- **Index** : non mesurable sur le jeu de démonstration (24 étudiants). Le planificateur garde un Seq Scan dans les deux cas.

## 4. Décisions prises

- **Notifications retirées du contrat** : aucun code ni test ne les référence. Les fichiers ont été réintroduits et implémentés par le lot #31 (PR #54).
- **`dryRun` défaut à `false`** : aligné sur le service et sur le fragment de l'équipe 2. Les notes de version et les exemples ont été corrigés en conséquence.
- **Import de l'équipe 2** : version la plus récente de leur branche (`f3a34aa`), avec cinq tests existants mis à jour pour correspondre à leur comportement (aucun test supprimé).

## 5. Écarts et points ouverts

| Point | Propriétaire | Action |
|---|---|---|
| Deux approbations sur PR #50 (`platform/` modifié) | Équipe propriétaire | Demander les revues |
| Revue de PR #51 et branchement dans `platform/shell/` (issue #32) | P3 | Enregistrer `CoreDataModule`, Compose, Caddy, vérification locale |
| Preuve CI sur base PostgreSQL vide (issue #10) | P3 | Chantier dédié |
| Démo staging et acceptation PO (issue #10) | PO | Planifier la Sprint Review |
| Notifications (issue #30) | PO / architecte | Décider du report, puis fermer ou reprogrammer |
| Mesure des index sur volume réel | P2 | Optionnel, à faire si le temps le permet |
| Lot de rapport et synchronisation de branche | Équipe 2 | Aligner `f3a34aa` sur la version fusionnée |
| Équipes 3 et 4 : aucune branche livrée | Équipes 3 et 4 | Hors de notre périmètre |
| ADR-0008 et ADR-0009 au statut « Proposé » | Architecte | Décider de l'acceptation |

## 6. Limites connues

- Le fichier `docs/preuves-performance-import.md` (équipe 2) contient encore des tableaux vides : il n'a pas été modifié.
- Les codes d'erreur d'import suivent l'énumération de l'équipe 2 ; les anciens codes (`COHORT_NOT_FOUND`, `DUPLICATE_IN_FILE`, `INCOMPLETE_ROW`) ne sont plus émis.
- Le déploiement hôte n'a pas été vérifié de bout en bout : il dépend de P3.

## 7. Prochaines étapes

1. Obtenir les deux approbations de PR #50.
2. P3 : revoir PR #51, enregistrer le module dans l'hôte, ajouter le service au Compose, vérifier avec Keycloak.
3. Décider du sort de l'issue #30.
4. Démo staging et acceptation PO pour l'issue #10.
