# Comptes de test et convention d'identifiants

- **Statut** : brouillon publié — identifiants à aligner avec le jeu de données de P2
- **Source unique** : [`keycloak/comptes-de-test.json`](../keycloak/comptes-de-test.json)

Toutes les personnes sont **fictives** (loi 18-07). Les noms contiennent « Test » exprès.

## 1. Mot de passe

**Tous les comptes : `estin-dev`.** Ce n'est pas un secret : il est public, documenté et ne sert
qu'aux environnements de développement et de staging. Aucun vrai compte ne doit l'utiliser.

## 2. Comptes

| Identifiant (login) | Nom | Rôles (`roles`) | `department_id` | Pour tester… |
|---|---|---|---|---|
| `etu-0001` | Yacine Test-Etudiant | `student` | `dep-0001` | parcours étudiant |
| `etu-0002` | Lina Test-Etudiante | `student` | `dep-0002` | isolement entre départements |
| `ens-0001` | Samir Test-Enseignant | `teacher` | `dep-0001` | parcours enseignant |
| `ens-0002` | Nadia Test-Enseignante | `teacher` | `dep-0002` | enseignant d'un autre département |
| `ens-0003` | Karim Test-Chef | `teacher`, `department-head` | `dep-0001` | chef de département (cumul de rôles) |
| `ens-0004` | Amel Test-Cheffe | `teacher`, `department-head` | `dep-0002` | chef hors de son département → 403 |
| `adm-0001` | Sofiane Test-Scolarite | `administration` | — | administration (transverse) |
| `tst-0001` | Compte Sans-Role | — | — | « fermé par défaut » : 403 partout |

Adresse électronique : `<identifiant>@estin.test` (domaine réservé, n'existe pas).

## 3. Convention d'identifiants (à partager avec P2)

Format unique : **`<préfixe>-<4 chiffres>`**, minuscules, numérotation à partir de `0001`.

| Préfixe | Type de personne / objet | Propriétaire de la donnée |
|---|---|---|
| `etu-` | Étudiant | P2 (référentiel) |
| `ens-` | Enseignant (y compris chef de département) | P2 |
| `adm-` | Personnel administratif | P2 |
| `dep-` | Département | P2 |
| `tst-` | Compte technique de test, **sans fiche dans le référentiel** | P1 |

Règles :

1. **L'identifiant est le même partout** : login Keycloak, claim `person_id`, clé dans le référentiel
   P2 et dans les tables des modules. Pas de table de correspondance.
2. Le préfixe dit le **type de personne**, pas le rôle : un chef de département reste `ens-`. Les
   rôles vivent dans Keycloak.
3. Un identifiant n'est jamais réutilisé ni renuméroté.
4. Les numéros listés ici (`etu-0001`, `etu-0002`, `ens-0001`…`ens-0004`, `adm-0001`, `dep-0001`,
   `dep-0002`) **doivent exister dans le jeu de données P2** avec le même type et le même département.
   P2 est libre d'ajouter autant d'autres personnes que nécessaire (`etu-0003`…).
5. En cas de conflit : P2 fait foi pour les noms, libellés et rattachements ; P1 fait foi pour les
   identifiants des comptes de test listés ci-dessus et pour les rôles. On s'aligne via
   [interfaces.md](../../../docs/coordination/interfaces.md).

## 4. Obtenir un jeton en ligne de commande

Avec le realm de développement démarré (voir [keycloak/README.md](../keycloak/README.md)) :

```bash
curl -s -X POST http://localhost:8080/realms/estin/protocol/openid-connect/token \
  -d grant_type=password -d client_id=estin-dev-cli \
  -d username=ens-0003 -d password=estin-dev
```

Le champ `access_token` de la réponse s'utilise dans `Authorization: Bearer …`. Pour le décoder :
coller le jeton dans un décodeur local, ou `cut -d. -f2 | base64 -d` (ajouter le remplissage `=`
si besoin). Le client `estin-dev-cli` n'existe que pour le développement et les tests automatisés.

## 5. Ajouter un compte

Éditer `keycloak/comptes-de-test.json`, puis régénérer le realm :

```bash
node platform/identity/keycloak/generate-realm.mjs
```

Ouvrir une PR vers P1 ; mettre à jour le tableau ci-dessus.
