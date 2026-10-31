# Modèle des données de référence

- **Statut** : proposition de P2, **à valider en comité d'architecture**
- **Version** : 0.2.0 (Sprint 0)
- **Contrat associé** : [referentiel.openapi.yaml](../contracts/referentiel.openapi.yaml)
- **Stockage (préliminaire)** : [prisma/schema.prisma](../prisma/schema.prisma), schéma PostgreSQL `core_data`

Le noyau est l'unique source de vérité de ces données. Les modules métier ne stockent que les
**identifiants** (`etu-0083`, `ens-0009`, `pro-2026-3cs-ia`, `sal-c101`…) et relisent le reste via l'API.

## Diagramme de classes

Les noms de classes et d'attributs sont ceux du contrat (identifiants de code en anglais) ;
le [glossaire](#glossaire) donne la correspondance en français.

```mermaid
classDiagram
  direction LR

  class AcademicYear {
    +AcademicYearId id  «au-2026-2027»
    +string label
    +date startDate
    +date endDate
    +AcademicYearStatus status
    +Semester[1..2] semesters
  }
  class Semester {
    <<valeur>>
    +int number
    +date startDate
    +date endDate
  }
  class Department {
    +DepartmentId id  «dep-0002»
    +string code
    +string name
    +TeacherId headTeacherId [0..1]
  }
  class Cohort {
    +CohortId id  «pro-2026-3cs-ia»
    +string code
    +string label
    +Level level
    +Cycle cycle
    +int studentCount
  }
  class Group {
    +GroupId id  «grp-2026-3cs-ia-g1»
    +string code
    +string label
  }
  class Student {
    +StudentId id  «etu-0083»
    +string registrationNumber
    +string lastName
    +string firstName
    +string lastNameAr
    +string firstNameAr
    +Sex sex
    +date birthDate  🔒
    +string birthPlace  🔒
    +string institutionalEmail
    +int entryYear
    +StudentStatus status
  }
  class Teacher {
    +TeacherId id  «ens-0009»
    +string staffNumber
    +string title
    +string lastName
    +string firstName
    +string lastNameAr
    +string firstNameAr
    +Sex sex
    +string institutionalEmail
    +Grade grade
    +EmploymentStatus employmentStatus
    +string[] domains
    +bool active
  }
  class Room {
    +RoomId id  «sal-c101»
    +string code
    +string label
    +string building
    +int floor
    +RoomType type
    +int capacity
    +int examCapacity
    +Equipment[] equipment
    +bool accessible
    +bool active
  }

  AcademicYear "1" *-- "2" Semester : découpée en
  AcademicYear "1" -- "0..*" Cohort : organise
  Department "1" -- "0..*" Cohort : rattache
  Cohort "1" *-- "1..*" Group : divisée en
  Cohort "1" -- "0..*" Student : inscrit
  Group "1" -- "0..*" Student : affecte
  Department "1" -- "0..*" Teacher : emploie
  Department "0..1" --> "0..1" Teacher : dirigé par

  class Level {
    <<énumération>>
    1CP
    2CP
    1CS
    2CS
    3CS
  }
  class StudentStatus {
    <<énumération>>
    enrolled
    suspended
    withdrawn
    graduated
  }
  class Grade {
    <<énumération>>
    PR
    MCA
    MCB
    MAA
    MAB
  }
  class RoomType {
    <<énumération>>
    lecture_hall
    classroom
    computer_lab
    research_lab
    meeting_room
  }
```

🔒 : champ restreint (minimisation, loi 18-07) — renvoyé seulement au rôle `administration` et à
l'étudiant lui-même (voir [Champs lisibles par rôle](#champs-lisibles-par-rôle)).

## Champs lisibles par rôle

Rôles de P1 ([roles-et-permissions.md](../../identity/docs/roles-et-permissions.md)). Réponse de P2
à la note ¹ de P1 : ce qu'un `teacher` lit dans une fiche étudiant.

| Fiche étudiant | `student` | `teacher` | `department-head` | `administration` |
|---|---|---|---|---|
| Accès | 👤 sa fiche seulement | ✅ toutes | ✅ toutes | ✅ toutes |
| `id`, `registrationNumber` | ✅ | ✅ | ✅ | ✅ |
| `lastName`, `firstName`, `lastNameAr`, `firstNameAr`, `sex` | ✅ | ✅ | ✅ | ✅ |
| `institutionalEmail` (adresse de l'école) | ✅ | ✅ | ✅ | ✅ |
| `cohortId`, `groupId`, `level`, `departmentId`, `academicYearId`, `entryYear`, `status` | ✅ | ✅ | ✅ | ✅ |
| `birthDate`, `birthPlace` 🔒 | ✅ | — | — | ✅ |

Pourquoi : un enseignant a besoin d'identifier l'étudiant (nom, matricule), de savoir où il est
inscrit (promotion, groupe, statut) et de le contacter par l'adresse de l'école, pour les notes,
stages et PFE. La date et le lieu de naissance ne servent qu'aux actes administratifs
(attestations, diplômes). Le référentiel ne contient **aucun contact personnel** (téléphone,
adresse, e-mail privé) : rien à restreindre de plus. Un champ « restreint » est **absent** de la
réponse (et non `null`), pour tous les points d'accès qui renvoient des fiches étudiants.

Enseignants, promotions, salles, départements et années : tous les champs sont lisibles par les
quatre rôles (annuaire professionnel, aucune donnée personnelle sensible).

## Règles de gestion

1. **Promotion** = un niveau (`1CP`…`3CS`) d'un département pendant une année universitaire.
   Le cycle préparatoire (1CP, 2CP) relève du département `dep-0001` ; le cycle supérieur
   (1CS, 2CS, 3CS) d'un département de spécialité (`dep-0002`, `dep-0003`).
2. Une promotion compte au moins un **groupe** (TD/TP). Un étudiant appartient à exactement une
   promotion et un groupe de cette promotion **pour une année donnée**.
3. Au Sprint 0, la fiche étudiant de l'API décrit l'**inscription de l'année** : un nouvel identifiant de
   promotion chaque année, l'identifiant de l'étudiant (`etu-NNNN`) ne change jamais.
   En base, l'inscription est déjà une table à part (`Enrollment`, une ligne par étudiant et par
   année) : l'historique pourra être exposé plus tard sans changement cassant.
4. `level`, `departmentId` et `academicYearId` de l'étudiant sont **recopiés de sa promotion**
   (lecture seule) pour éviter un second appel ; la promotion fait foi.
5. Exactement une année universitaire a le statut `current`. Les listes d'étudiants et de
   promotions sont filtrées par défaut sur cette année.
6. Le chef de département est un enseignant **du même département** ; le poste peut être vacant.
7. La **disponibilité** des salles (créneaux) relève de l'emploi du temps, pas du référentiel :
   le noyau ne décrit que la salle (type, capacité, équipements, accessibilité, en service ou non).
8. Les identifiants sont **stables et opaques** pour les modules : on ne les décode pas pour en
   déduire une information (utiliser les champs). Voir [conventions-identifiants.md](conventions-identifiants.md).
9. Rien n'est supprimé physiquement : un enseignant parti passe `active: false`, une salle en
   travaux `active: false`, un étudiant change de `status`.

## Hors périmètre du Sprint 0 (évolutions envisagées)

| Sujet | Pourquoi plus tard | Clients |
|---|---|---|
| Personnels administratifs | Rôle `administration` porté par P1 ; besoin de fiche non exprimé | Scolarité |
| Modules d'enseignement (matières, coefficients) | Appartiennent probablement à la scolarité ; à arbitrer en comité | Scolarité, EDT |
| Historique des inscriptions (API) | Pas de besoin au Sprint 0 ; déjà stocké (`Enrollment`) | Scolarité |
| Écriture (création, mise à jour) | Le référentiel est alimenté par l'administration ; contrat d'écriture à concevoir | Scolarité |
| Notifications, fichiers | Autres services du noyau, contrats à venir | Toutes |

## Points soumis au comité

1. Découpage **promotion = niveau × département × année**, avec groupes imbriqués.
2. Champs restreints (`birthDate`, `birthPlace`, réservés à `administration` et à l'intéressé) et rôles par opération (`x-estin-roles` du contrat).
3. Statuts d'étudiant (`enrolled`, `suspended`, `withdrawn`, `graduated`) : liste suffisante pour la scolarité ?
4. Les **matières** relèvent-elles du noyau ou de la scolarité ?
5. Identifiants lisibles à préfixe (ADR-0004, `Proposé`).

## Stockage (préliminaire)

[`prisma/schema.prisma`](../prisma/schema.prisma) traduit ce modèle pour PostgreSQL, schéma `core_data`
(aucune migration au Sprint 0). Différences avec la vue de l'API, invisibles pour les modules :

- `Enrollment` (inscription annuelle : promotion, groupe, statut) est séparée de `Student` ;
- `level`, `departmentId`, `academicYearId` de la fiche étudiant sont calculés depuis la promotion ;
- `Semester` est une table liée à l'année ; `studentCount` d'une promotion est calculé ;
- les valeurs d'énumération stockées sont celles du contrat (`1CP`, `M.`… via `@map`).

## Glossaire

| Contrat (anglais) | Français |
|---|---|
| `Student` | Étudiant |
| `Teacher` | Enseignant |
| `Department` | Département |
| `Cohort` | Promotion |
| `Group` | Groupe (TD/TP) |
| `AcademicYear` / `Semester` | Année universitaire / semestre |
| `Room` | Salle |
| `registrationNumber` | Matricule étudiant |
| `staffNumber` | Matricule enseignant |
| `headTeacherId` | Chef de département |
| `entryYear` | Année d'entrée à l'école |
| `examCapacity` | Capacité en configuration d'examen |
| `employmentStatus` : `permanent` / `adjunct` | Permanent / vacataire |
| `grade` : `PR`, `MCA`, `MCB`, `MAA`, `MAB` | Professeur, maître de conférences A/B, maître assistant A/B |
| `status` : `enrolled`, `suspended`, `withdrawn`, `graduated` | Inscrit, suspendu, abandon, diplômé |
