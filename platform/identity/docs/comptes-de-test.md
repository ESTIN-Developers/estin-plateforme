# Comptes de test et convention d'identifiants

- **Statut** : brouillon publié — v0.2, aligné sur le jeu de données de P2
- **Source** : [`keycloak/comptes-de-test.json`](../keycloak/comptes-de-test.json) (identifiants et
  rôles, P1) + [`platform/core-data/data/`](../../core-data/data/) (noms, e-mails, départements, P2)

Toutes les personnes sont **fictives** (loi 18-07).

## 1. Qui fait foi

| Donnée | Source de vérité |
|---|---|
| Personnes, noms, e-mails, départements, chefs de département (`headTeacherId`) | **P2** — référentiel ([conventions-identifiants.md](../../core-data/docs/conventions-identifiants.md), [ADR-0004](../../../docs/adr/0004-identifiants-referentiel.md)) |
| Rôles, noms des claims, liste des comptes de test, mot de passe de test | **P1** |

Le générateur du realm lit le référentiel de P2 et **échoue** si un compte `etu-`/`ens-` n'y existe
pas, ou si le rôle `department-head` ne correspond pas au `headTeacherId` du département.

## 2. Mot de passe

**Tous les comptes : `estin-dev`.** Ce n'est pas un secret : il est public, documenté et ne sert
qu'aux environnements de développement et de staging.

## 3. Comptes

| Identifiant (login) | Personne (P2) | Rôles (`roles`) | `department_id` | Pour tester… |
|---|---|---|---|---|
| `etu-0001` | Idir Boukhalfa, 1CP | `student` | `dep-cp` | étudiant du cycle préparatoire (EDT) |
| `etu-0083` | Karim Ouali, 3CS IA | `student` | `dep-ia` | étudiant de fin de cycle (stages, PFE) |
| `etu-0055` | Nassim Mansouri, 1CS | `student` | `dep-cyb` | isolement entre départements |
| `ens-0002` | Rayan Yahiaoui | `teacher` | `dep-cp` | enseignant du cycle préparatoire |
| `ens-0010` | Meriem Lounis | `teacher` | `dep-ia` | encadrant PFE |
| `ens-0018` | Lina Boukhalfa | `teacher` | `dep-cyb` | enseignant d'un autre département |
| `ens-0001` | Amina Ferhat | `teacher`, `department-head` | `dep-cp` | cheffe du département CP |
| `ens-0009` | Idir Saidi | `teacher`, `department-head` | `dep-ia` | chef du département IA (validation des sujets) |
| `ens-0017` | Yasmine Cherif | `teacher`, `department-head` | `dep-cyb` | cheffe hors de son département → 403 |
| `adm-0001` | Sofiane Test-Scolarite (pas de fiche P2) | `administration` | — | administration (transverse) |
| `tst-0001` | Compte Sans-Role (pas de fiche P2) | — | — | « fermé par défaut » : 403 partout |

Adresses électroniques : celles de la fiche P2 (`prenom.nom@etu.estin.test`,
`prenom.nom@estin.test`) ; `adm-0001@estin.test` et `tst-0001@estin.test` pour les deux autres.
Domaines réservés : aucun courriel réel ne peut partir.

## 4. Convention d'identifiants

Celle de P2 ([conventions-identifiants.md](../../core-data/docs/conventions-identifiants.md)) :

| Préfixe | Objet | Exemple |
|---|---|---|
| `etu-` + 4 chiffres | Étudiant | `etu-0083` |
| `ens-` + 4 chiffres | Enseignant (y compris chef de département) | `ens-0009` |
| `adm-` + 4 chiffres | Personnel administratif (pas de fiche P2 au Sprint 0) | `adm-0001` |
| `dep-` + code | Département | `dep-ia` |
| `tst-` + 4 chiffres | Compte technique de test, **propre à P1, jamais dans le référentiel** | `tst-0001` |

Règles côté identité :

1. **L'identifiant est le même partout** : login Keycloak, claim `person_id`, clé du référentiel P2
   et des tables des modules. Pas de table de correspondance.
2. Le préfixe dit le **type de personne**, pas le rôle : un chef de département reste `ens-`.
3. Un identifiant n'est jamais réutilisé ni renuméroté.

## 5. Obtenir un jeton en ligne de commande

Keycloak démarré (docker-compose de P3, ou voir [keycloak/README.md](../keycloak/README.md)) :

```bash
curl -s -X POST http://localhost:8080/realms/estin/protocol/openid-connect/token -d grant_type=password -d client_id=estin-dev-cli -d username=ens-0009 -d password=estin-dev
```

Le champ `access_token` s'utilise dans `Authorization: Bearer …`. Le client `estin-dev-cli` n'existe
que pour le développement et les tests.

Dans les **tests automatisés**, inutile de démarrer Keycloak : `@estin/identity-auth/testing`
fabrique des jetons signés pour ces mêmes comptes (voir [le README du paquet](../auth/README.md)).

## 6. Ajouter ou modifier un compte

1. Choisir une personne existante dans `platform/core-data/data/` (ou un `tst-` pour un cas technique).
2. L'ajouter à `keycloak/comptes-de-test.json` avec ses rôles.
3. `node platform/identity/keycloak/generate-realm.mjs`
4. Mettre à jour le tableau ci-dessus et `TEST_ACCOUNTS` dans `auth/src/testing/test-accounts.ts`
   (un test vérifie la cohérence), puis PR vers P1.
