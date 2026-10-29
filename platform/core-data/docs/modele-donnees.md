# Modèle des données de référence

- **Statut** : proposition de P2, **à valider en comité d'architecture**
- **Version** : 0.1.0 (Sprint 0)
- **Contrat associé** : [referentiel.openapi.yaml](../contracts/referentiel.openapi.yaml)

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
    +DepartmentId id  «dep-ia»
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

🔒 : champ restreint (minimisation, loi 18-07) — renvoyé seulement aux rôles `administration`,
`department_head` et à l'étudiant lui-même.

## Règles de gestion

1. **Promotion** = un niveau (`1CP`…`3CS`) d'un département pendant une année universitaire.
   Le cycle préparatoire (1CP, 2CP) relève du département `dep-cp` ; le cycle supérieur
   (1CS, 2CS, 3CS) d'un département de spécialité (`dep-ia`, `dep-cyb`).
2. Une promotion compte au moins un **groupe** (TD/TP). Un étudiant appartient à exactement une
   promotion et un groupe de cette promotion **pour une année donnée**.
3. Au Sprint 0, la fiche étudiant décrit l'**inscription de l'année** : un nouvel identifiant de
   promotion chaque année, l'identifiant de l'étudiant (`etu-NNNN`) ne change jamais.
   L'historique des inscriptions (parcours) est hors périmètre du Sprint 0 (évolution non cassante prévue).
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
| Historique des inscriptions | Pas de besoin au Sprint 0 | Scolarité |
| Écriture (création, mise à jour) | Le référentiel est alimenté par l'administration ; contrat d'écriture à concevoir | Scolarité |
| Notifications, fichiers | Autres services du noyau, contrats à venir | Toutes |

## Points soumis au comité

1. Découpage **promotion = niveau × département × année**, avec groupes imbriqués.
2. Champs restreints (`birthDate`, `birthPlace`) et matrice de rôles proposée (voir le contrat, `x-estin-roles`).
3. Statuts d'étudiant (`enrolled`, `suspended`, `withdrawn`, `graduated`) : liste suffisante pour la scolarité ?
4. Les **matières** relèvent-elles du noyau ou de la scolarité ?
5. Identifiants lisibles à préfixe (ADR-0004, `Proposé`).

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
