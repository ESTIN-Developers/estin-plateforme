## Quoi et pourquoi

<!-- Story ou ticket lié, et ce que cette PR change. -->

## Definition of Done

- [ ] CI verte (lint, tests, build)
- [ ] Contrat OpenAPI à jour et conforme au code
- [ ] Accès protégés par le bon rôle
- [ ] Tests unitaires sur la logique métier ; au moins un test d'intégration par endpoint
- [ ] Documentation à jour (README, ADR si décision)
- [ ] Aucune donnée réelle (loi 18-07)

### Si la PR touche `platform/`

- [ ] Note de version et exemple d'utilisation pour les équipes métier
- [ ] Aucun changement cassant de contrat publié (sinon : `/v2`, ADR et annonce au Scrum of Scrums)
- [ ] Deux approbations, dont une de l'équipe propriétaire
