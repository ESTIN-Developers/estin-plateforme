# Modules métier

Un dossier par module : `modules/stages/`, `modules/pfe/`, `modules/scolarite/`…
Chaque module est créé à partir du gabarit fourni par P3 (disponible à la fin du Sprint 0).

## Règles

- Un module n'accède jamais au code ni aux tables d'un autre module : il passe par son API publique.
- Les étudiants, enseignants, promotions et salles se lisent **uniquement** via l'API du noyau (P2).
- Chaque endpoint vérifie le jeton et le rôle (bibliothèque de P1).
- Interface construite avec les composants du design system (P3), en français.
- Un `README.md` par module.

## Besoin envers le socle ?

Ouvrir un ticket avec l'étiquette `platform-request`. L'équipe plateforme concernée fournit un
contournement (mock, donnée de test) sous 48 h, puis la vraie solution au sprint suivant.
