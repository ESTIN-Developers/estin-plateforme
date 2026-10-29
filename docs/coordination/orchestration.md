# Orchestration et autonomie des équipes

Le chef d'orchestre (@dalil) fixe le cap, arbitre et débloque. **Il ne pilote pas le travail
quotidien des équipes.** Ce document dit ce qu'une équipe décide seule et ce qui remonte.

## Qui décide quoi

| Décision | Qui décide | Trace |
|---|---|---|
| Organisation interne, découpage des tâches, priorités du sprint | L'équipe seule (PO + équipe) | Backlog de l'équipe |
| Conception interne au périmètre (code, structure des dossiers, tests) | L'équipe seule | README de l'équipe |
| Nouveau contrat ou ajout **non cassant** à un contrat publié | L'équipe, puis annonce au Scrum of Scrums | Note de version |
| Modification **cassante** d'un contrat publié | Comité d'architecture | ADR + `/v2` + préavis d'un sprint |
| Interface entre deux équipes plateforme (ex. format du JWT consommé par P2) | Les deux équipes s'accordent directement | Ligne dans `interfaces.md` |
| Désaccord persistant entre équipes | Comité, puis chef d'orchestre en dernier ressort | ADR |
| Choix structurant (stack, nouvelle brique, dépendance lourde) | Comité, validé par le chef d'orchestre | ADR `Accepté` |
| Changement du cadre de travail lui-même | Chef d'orchestre | Mise à jour de `cadre-de-travail.md` |

Règle par défaut : **si la décision n'a d'effet qu'à l'intérieur de votre périmètre, vous la prenez.**
Si elle oblige une autre équipe à changer son travail, elle passe par `interfaces.md` ou un ADR.

## Ce que les équipes doivent rendre visible

L'autonomie a une contrepartie : la transparence. Chaque équipe tient à jour, sans qu'on le lui demande :

- l'état de ses livrables du Sprint 0 dans la charte de son équipe (cases à cocher) ;
- ses lignes dans [interfaces.md](interfaces.md) (ce qu'elle fournit, ce qu'elle attend) ;
- ses blocages, signalés au Scrum of Scrums dès qu'ils durent plus d'une journée de travail.

## Quand le chef d'orchestre intervient

- Un jalon est manqué ou menacé.
- Deux équipes sont en désaccord et le comité ne tranche pas.
- Un ADR attend validation.
- Une équipe métier est bloquée depuis plus de 48 h sans contournement.

En dehors de ces cas, il observe (journal du Scrum of Scrums, `interfaces.md`, PR) et n'intervient pas.

## Sessions Claude

Les sessions Claude qui jouent P1, P2 ou P3 suivent exactement les mêmes règles que les équipes
humaines : elles travaillent sur leur propre branche, uniquement dans leur périmètre, et
proposent leurs ADR en statut `Proposé`. Leur travail arrive dans `main` par Pull Request, relue
par le chef d'orchestre.
