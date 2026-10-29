# Notes de version — P1 Identité et accès

## 0.1.0 — Sprint 0 (2026-10-29) — brouillon publié

Premiers contrats, en attente de validation du comité. Pas encore de code.

**Ajouté**

- Rôles `student`, `teacher`, `administration`, `department-head` et matrice des permissions du socle
  → [roles-et-permissions.md](roles-et-permissions.md)
- Format du jeton (`person_id`, `roles`, `department_id`), JSON Schema et exemple décodé
  → [format-jwt.md](format-jwt.md), [ADR-0003](../../../docs/adr/0003-claims-du-jeton.md) (Proposé)
- 8 comptes de test fictifs, mot de passe `estin-dev`, convention d'identifiants partagée avec P2
  → [comptes-de-test.md](comptes-de-test.md)
- Règles de nommage `/api/v1/<module>/…` et principe « fermé par défaut »
  → [routes-passerelle.md](routes-passerelle.md)
- Realm Keycloak de développement importable → [keycloak/README.md](../keycloak/README.md)

**Exemple d'utilisation pour une équipe métier**

```bash
# 1. Démarrer le faux serveur (voir keycloak/README.md), puis :
TOKEN=$(curl -s -X POST http://localhost:8080/realms/estin/protocol/openid-connect/token \
  -d grant_type=password -d client_id=estin-dev-cli -d username=ens-0001 -d password=estin-dev \
  | sed -E 's/.*"access_token":"([^"]+)".*/\1/')
# 2. Appeler une API (mock P2 ou votre module) avec ce jeton :
curl -H "Authorization: Bearer $TOKEN" http://localhost/api/v1/core-data/students
```

**À venir** : bibliothèque `@estin/identity-auth` (guard global, `@Roles`, `@Public`, `@CurrentUser`),
dès que l'espace de travail pnpm + Nx de P3 est disponible.
