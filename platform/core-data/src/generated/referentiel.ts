// FICHIER GÉNÉRÉ par scripts/generate-contract.mjs (openapi-typescript) — ne pas éditer.
// Source : contracts/source/referentiel.openapi.yaml

export interface paths {
  '/api/v1/core-data/students': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Lister les étudiants
     * @description Exemples : étudiants de 3CS en IA (`level=3CS&departmentId=dep-0002`), d'un groupe de TD
     *     (`groupId=grp-2026-1cp-g1`), résolution groupée (`ids=etu-0083,etu-0084`).
     *     Par défaut, l'année universitaire **en cours** est sélectionnée.
     */
    get: operations['listStudents'];
    put?: never;
    /**
     * Créer un étudiant et son inscription annuelle
     * @description Crée l'identité de l'étudiant et son inscription pour l'année universitaire demandée dans
     *     une seule transaction. L'identifiant `etu-NNNN` est généré par le noyau ; le matricule et
     *     l'e-mail institutionnel doivent être uniques.
     */
    post: operations['createStudent'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/core-data/students/{studentId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Lire la fiche d'un étudiant */
    get: operations['getStudent'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /**
     * Modifier un étudiant ou son inscription
     * @description Modification partielle : seuls les champs fournis sont modifiés. Si `enrollment` est fourni,
     *     l'inscription de l'année indiquée est créée ou mise à jour. Le matricule et l'e-mail
     *     institutionnel restent uniques.
     */
    patch: operations['updateStudent'];
    trace?: never;
  };
  '/api/v1/core-data/teachers': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Lister les enseignants
     * @description Exemples : encadrants possibles en cybersécurité (`departmentId=dep-0003&employmentStatus=permanent`),
     *     recherche par domaine (`q=cryptographie`).
     */
    get: operations['listTeachers'];
    put?: never;
    /**
     * Créer un enseignant
     * @description Crée une fiche enseignant dans un département existant. L'identifiant `ens-NNNN` est généré
     *     par le noyau ; le matricule `ENS-NNNN` et l'e-mail institutionnel doivent être uniques.
     */
    post: operations['createTeacher'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/core-data/teachers/{teacherId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Lire la fiche d'un enseignant */
    get: operations['getTeacher'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /**
     * Modifier un enseignant
     * @description Modification partielle ; seuls les champs fournis sont modifiés.
     */
    patch: operations['updateTeacher'];
    trace?: never;
  };
  '/api/v1/core-data/cohorts': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Lister les promotions
     * @description Par défaut, les promotions de l'année universitaire en cours.
     */
    get: operations['listCohorts'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/core-data/cohorts/{cohortId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Lire une promotion (avec ses groupes) */
    get: operations['getCohort'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/core-data/rooms': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Lister les salles
     * @description Exemples : salles de TP d'au moins 20 places (`type=computer_lab&minCapacity=20`),
     *     salles équipées en visioconférence pour une soutenance (`equipment=video_conference`).
     *     La disponibilité horaire relève de l'emploi du temps, pas du référentiel.
     */
    get: operations['listRooms'];
    put?: never;
    /**
     * Créer une salle
     * @description Crée une salle. L'identifiant `sal-…` est dérivé du code unique fourni ; le code ne peut plus
     *     être réutilisé. La capacité d'examen ne peut pas dépasser la capacité.
     */
    post: operations['createRoom'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/core-data/rooms/{roomId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Lire une salle */
    get: operations['getRoom'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /**
     * Modifier une salle
     * @description Modification partielle ; seuls les champs fournis sont modifiés. Le code peut changer, mais
     *     l'identifiant `sal-…` reste stable (ADR-0004). La capacité d'examen ne peut pas dépasser la
     *     capacité.
     */
    patch: operations['updateRoom'];
    trace?: never;
  };
  '/api/v1/core-data/departments': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Lister les départements
     * @description Liste courte, non paginée.
     */
    get: operations['listDepartments'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/core-data/departments/{departmentId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Lire un département */
    get: operations['getDepartment'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/core-data/academic-years': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Lister les années universitaires
     * @description Liste courte, non paginée, de la plus récente à la plus ancienne. `status=current` donne l'année en cours.
     */
    get: operations['listAcademicYears'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/core-data/academic-years/{academicYearId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Lire une année universitaire */
    get: operations['getAcademicYear'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/core-data/imports/students': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Importer des étudiants depuis un fichier CSV
     * @description Importe une liste d'étudiants au format CSV (5 000 lignes et 5 Mo au plus).
     *     `dryRun=true` (défaut) valide et compte sans écrire dans les tables métier.
     *     `mode=partial` (défaut) applique les lignes valides et ignore les autres ;
     *     `mode=atomic` n'applique rien si une ligne est invalide. Le matricule est la clé
     *     d'idempotence : rejouer le même fichier met à jour sans créer de doublon.
     */
    post: operations['importStudentsCsv'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/core-data/imports/{importId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Relire le rapport d'un import */
    get: operations['getImportReport'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/core-data/notifications': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Lister les notifications de l'appelant
     * @description Un appelant ne voit que les notifications dont il est le destinataire.
     */
    get: operations['listNotifications'];
    put?: never;
    /**
     * Envoyer une notification in-app
     * @description `administration` peut notifier tout destinataire ; `teacher` et `department-head` peuvent
     *     notifier les destinataires de leur département. L'expéditeur est déduit du jeton.
     */
    post: operations['createNotification'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/core-data/notifications/{notificationId}/read': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /**
     * Marquer une notification comme lue
     * @description Marque comme lue la notification dont l'appelant est le destinataire. L'opération est
     *     idempotente ; une notification inconnue ou destinée à un autre compte renvoie `404`.
     */
    patch: operations['markNotificationRead'];
    trace?: never;
  };
  '/api/v1/core-data/files': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Déposer un fichier
     * @description Dépose un fichier encodé en base64 (5 Mo au plus une fois décodé ; types pdf, png, jpeg,
     *     docx ou txt). Le nom est nettoyé pour empêcher toute traversée de chemin.
     */
    post: operations['uploadFile'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/core-data/files/{fileId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Lire les métadonnées d'un fichier
     * @description Accessible au propriétaire du fichier et à `administration`.
     */
    get: operations['getFileMetadata'];
    put?: never;
    post?: never;
    /**
     * Supprimer logiquement un fichier
     * @description Suppression logique (`deletedAt`) : le fichier n'est plus lisible ensuite (`404`). Accessible
     *     au propriétaire et à `administration`.
     */
    delete: operations['deleteFile'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/core-data/files/{fileId}/content': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Télécharger le contenu d'un fichier
     * @description Accessible au propriétaire du fichier et à `administration`.
     */
    get: operations['getFileContent'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}
export type webhooks = Record<string, never>;
export interface components {
  schemas: {
    /**
     * Erreur
     * @description Format d'erreur commun de la plateforme ESTIN (v1). Toute réponse HTTP 4xx ou 5xx d'une API /api/v1/… renvoie ce corps, avec le type de contenu application/json.
     */
    Error: {
      /**
       * @description Code machine stable, en majuscules : <DOMAINE>_<CAUSE>. Les codes génériques sont listés dans catalogue.json ; un module préfixe ses propres codes par son identifiant (ex. STAGES_OFFER_EXPIRED). Un client ne s'appuie que sur ce champ, jamais sur le message.
       * @example VALIDATION_FAILED
       * @example RESOURCE_NOT_FOUND
       * @example AUTH_FORBIDDEN
       * @example STAGES_OFFER_EXPIRED
       */
      code: string;
      /**
       * @description Message lisible, en français, affichable à l'utilisateur final. Ne contient ni trace technique, ni donnée personnelle, ni secret.
       * @example La requête contient des champs invalides.
       */
      message: string;
      /** @description Informations complémentaires, facultatives, dont la forme dépend du code. VALIDATION_FAILED : forme « validation ». INTERNAL_ERROR : uniquement requestId. Autres codes : objet libre documenté dans le contrat OpenAPI du module, ou null. */
      detail?:
        | components['schemas']['validationDetail']
        | components['schemas']['requestIdDetail']
        | Record<string, never>
        | null;
      $defs: {
        /** Détail d'une erreur de validation */
        validationDetail: {
          /** @description Une entrée par champ invalide. */
          fields: components['schemas']['fieldError'][];
          requestId?: components['schemas']['requestId'];
        };
        fieldError: {
          /** @description Chemin du champ, notation pointée (ex. « period.start », « students[2].id », « query.page »). */
          path: string;
          /** @description Règle violée : REQUIRED, TYPE, FORMAT, MIN_LENGTH, MAX_LENGTH, MINIMUM, MAXIMUM, NOT_ALLOWED, ou une règle métier en majuscules. */
          rule: string;
          /** @description Message en français pour ce champ, affichable sous le champ du formulaire. */
          message: string;
        };
        /** Détail réduit à l'identifiant de requête */
        requestIdDetail: {
          requestId: components['schemas']['requestId'];
        };
        /** @description Identifiant de la requête, repris de l'en-tête X-Request-Id (ajouté par Caddy ou par l'application hôte) et des journaux du serveur, pour le support. */
        requestId: string;
      };
    } & (unknown & unknown);
    /** @example etu-0083 */
    StudentId: string;
    /** @example ens-0009 */
    TeacherId: string;
    /** @example dep-0002 */
    DepartmentId: string;
    /** @example au-2026-2027 */
    AcademicYearId: string;
    /** @example pro-2026-3cs-ia */
    CohortId: string;
    /** @example grp-2026-3cs-ia-g1 */
    GroupId: string;
    /** @example sal-c101 */
    RoomId: string;
    /**
     * @description Identifiant d'une notification in-app (`not-XXXX`).
     * @example not-0001
     */
    NotificationId: string;
    /**
     * @description Identifiant d'un fichier déposé (`fil-XXXX`).
     * @example fil-0001
     */
    FileId: string;
    /**
     * @description Niveau d'études (1re/2e année du cycle préparatoire, 1re à 3e année du cycle supérieur).
     * @enum {string}
     */
    Level: '1CP' | '2CP' | '1CS' | '2CS' | '3CS';
    /**
     * @description `preparatory` : cycle préparatoire ; `higher` : cycle supérieur.
     * @enum {string}
     */
    Cycle: 'preparatory' | 'higher';
    /**
     * @description `enrolled` : inscrit ; `suspended` : inscription suspendue ; `withdrawn` : abandon ; `graduated` : diplômé.
     * @enum {string}
     */
    StudentStatus: 'enrolled' | 'suspended' | 'withdrawn' | 'graduated';
    /** @enum {string} */
    Sex: 'F' | 'M';
    /**
     * @description Grade de l'enseignant : `PR` professeur, `MCA`/`MCB` maître de conférences classe A/B,
     *     `MAA`/`MAB` maître assistant classe A/B.
     * @enum {string}
     */
    Grade: 'PR' | 'MCA' | 'MCB' | 'MAA' | 'MAB';
    /**
     * @description `permanent` : enseignant permanent ; `adjunct` : vacataire.
     * @enum {string}
     */
    EmploymentStatus: 'permanent' | 'adjunct';
    /**
     * @description `planned` : à venir ; `current` : en cours ; `closed` : clôturée.
     * @enum {string}
     */
    AcademicYearStatus: 'planned' | 'current' | 'closed';
    /**
     * @description `lecture_hall` amphithéâtre, `classroom` salle de TD, `computer_lab` salle de TP,
     *     `research_lab` laboratoire, `meeting_room` salle de réunion ou de soutenance.
     * @enum {string}
     */
    RoomType: 'lecture_hall' | 'classroom' | 'computer_lab' | 'research_lab' | 'meeting_room';
    /**
     * @description `projector` vidéoprojecteur, `interactive_board` tableau interactif, `computers` postes
     *     informatiques, `sound_system` sonorisation, `video_conference` visioconférence,
     *     `air_conditioning` climatisation, `isolated_network` réseau isolé, `gpu_servers` serveurs de calcul.
     * @enum {string}
     */
    Equipment:
      | 'projector'
      | 'interactive_board'
      | 'computers'
      | 'sound_system'
      | 'video_conference'
      | 'air_conditioning'
      | 'isolated_network'
      | 'gpu_servers';
    Student: {
      id: components['schemas']['StudentId'];
      /** @description Matricule (année d'entrée et numéro d'ordre). */
      registrationNumber: string;
      /** @description Nom (caractères latins). */
      lastName: string;
      /** @description Prénom (caractères latins). */
      firstName: string;
      /** @description Nom en arabe. */
      lastNameAr?: string;
      /** @description Prénom en arabe. */
      firstNameAr?: string;
      sex: components['schemas']['Sex'];
      /**
       * Format: date
       * @description Date de naissance. Réservé à `administration` et à l'étudiant lui-même.
       */
      birthDate?: string;
      /** @description Wilaya de naissance. Réservé à `administration` et à l'étudiant lui-même. */
      birthPlace?: string;
      /** Format: email */
      institutionalEmail: string;
      cohortId: components['schemas']['CohortId'];
      groupId: components['schemas']['GroupId'];
      /** @description Recopié de la promotion, pour éviter un second appel. */
      level: components['schemas']['Level'];
      departmentId: components['schemas']['DepartmentId'];
      academicYearId: components['schemas']['AcademicYearId'];
      /** @description Année d'entrée à l'école. */
      entryYear: number;
      status: components['schemas']['StudentStatus'];
    };
    Teacher: {
      id: components['schemas']['TeacherId'];
      /** @description Matricule de l'enseignant. */
      staffNumber: string;
      /**
       * @description Titre d'usage.
       * @enum {string}
       */
      title: 'Pr' | 'Dr' | 'M.' | 'Mme';
      lastName: string;
      firstName: string;
      lastNameAr?: string;
      firstNameAr?: string;
      sex: components['schemas']['Sex'];
      /** Format: email */
      institutionalEmail: string;
      departmentId: components['schemas']['DepartmentId'];
      grade: components['schemas']['Grade'];
      employmentStatus: components['schemas']['EmploymentStatus'];
      /** @description Domaines d'enseignement et de recherche (utile pour choisir un encadrant). */
      domains: string[];
      active: boolean;
    };
    Department: {
      id: components['schemas']['DepartmentId'];
      /** @description Code court (CP, IA, CYB). */
      code: string;
      name: string;
      /** @description Chef de département (identifiant enseignant), ou `null` si le poste est vacant. */
      headTeacherId: components['schemas']['TeacherId'] | null;
    };
    AcademicYear: {
      id: components['schemas']['AcademicYearId'];
      /** @example 2026-2027 */
      label: string;
      /** Format: date */
      startDate: string;
      /** Format: date */
      endDate: string;
      status: components['schemas']['AcademicYearStatus'];
      semesters: {
        /** @enum {integer} */
        number: 1 | 2;
        /** Format: date */
        startDate: string;
        /** Format: date */
        endDate: string;
      }[];
    };
    Group: {
      id: components['schemas']['GroupId'];
      /** @example G1 */
      code: string;
      /** @example Groupe 1 */
      label: string;
    };
    /** @description Promotion = un niveau d'un département pendant une année universitaire. */
    Cohort: {
      id: components['schemas']['CohortId'];
      /** @example 3CS-IA */
      code: string;
      label: string;
      level: components['schemas']['Level'];
      cycle: components['schemas']['Cycle'];
      departmentId: components['schemas']['DepartmentId'];
      academicYearId: components['schemas']['AcademicYearId'];
      groups: components['schemas']['Group'][];
      /** @description Effectif inscrit. */
      studentCount: number;
    };
    Room: {
      id: components['schemas']['RoomId'];
      /** @example C101 */
      code: string;
      label: string;
      /** @example Bloc C */
      building: string;
      /** @description Étage (0 = rez-de-chaussée). */
      floor: number;
      type: components['schemas']['RoomType'];
      /** @description Places assises en cours. */
      capacity: number;
      /** @description Places en configuration d'examen. */
      examCapacity: number;
      equipment: components['schemas']['Equipment'][];
      /** @description Accessible aux personnes à mobilité réduite. */
      accessible: boolean;
      /** @description `false` : salle hors service (travaux…). */
      active: boolean;
    };
    /** @description Inscription annuelle d'un étudiant (promotion, groupe et statut). */
    EnrollmentInput: {
      academicYearId: components['schemas']['AcademicYearId'];
      cohortId: components['schemas']['CohortId'];
      groupId: components['schemas']['GroupId'];
      status: components['schemas']['StudentStatus'];
    };
    /**
     * @description Création d'un étudiant et de son inscription annuelle. L'identifiant `etu-NNNN` est généré
     *     par le noyau ; `registrationNumber` et `institutionalEmail` doivent être uniques.
     */
    StudentCreate: {
      /** @description Matricule (année d'entrée et numéro d'ordre), cohérent avec `entryYear`. */
      registrationNumber: string;
      lastName: string;
      firstName: string;
      lastNameAr?: string;
      firstNameAr?: string;
      sex: components['schemas']['Sex'];
      /**
       * Format: date
       * @description Date de naissance (AAAA-MM-JJ), ni future ni antérieure à 1900.
       */
      birthDate: string;
      birthPlace: string;
      /** Format: email */
      institutionalEmail: string;
      /** @description Année d'entrée à l'école ; doit correspondre aux 4 premiers chiffres du matricule. */
      entryYear: number;
      enrollment: components['schemas']['EnrollmentInput'];
    };
    /**
     * @description Modification partielle d'un étudiant. Seuls les champs fournis sont modifiés. Si
     *     `enrollment` est fourni, l'inscription de l'année indiquée est créée ou mise à jour.
     */
    StudentUpdate: {
      registrationNumber?: string;
      lastName?: string;
      firstName?: string;
      lastNameAr?: string;
      firstNameAr?: string;
      sex?: components['schemas']['Sex'];
      /** Format: date */
      birthDate?: string;
      birthPlace?: string;
      /** Format: email */
      institutionalEmail?: string;
      entryYear?: number;
      enrollment?: components['schemas']['EnrollmentInput'];
    };
    /** @description Création d'un enseignant. L'identifiant `ens-NNNN` est généré par le noyau. */
    TeacherCreate: {
      /** @description Matricule de l'enseignant, unique. */
      staffNumber: string;
      /** @enum {string} */
      title: 'Pr' | 'Dr' | 'M.' | 'Mme';
      lastName: string;
      firstName: string;
      lastNameAr?: string;
      firstNameAr?: string;
      sex: components['schemas']['Sex'];
      /** Format: email */
      institutionalEmail: string;
      departmentId: components['schemas']['DepartmentId'];
      grade: components['schemas']['Grade'];
      employmentStatus: components['schemas']['EmploymentStatus'];
      domains: string[];
      /** @description `true` par défaut : enseignant en activité. */
      active?: boolean;
    };
    /** @description Modification partielle d'un enseignant ; seuls les champs fournis sont modifiés. */
    TeacherUpdate: {
      staffNumber?: string;
      /** @enum {string} */
      title?: 'Pr' | 'Dr' | 'M.' | 'Mme';
      lastName?: string;
      firstName?: string;
      lastNameAr?: string;
      firstNameAr?: string;
      sex?: components['schemas']['Sex'];
      /** Format: email */
      institutionalEmail?: string;
      departmentId?: components['schemas']['DepartmentId'];
      grade?: components['schemas']['Grade'];
      employmentStatus?: components['schemas']['EmploymentStatus'];
      domains?: string[];
      active?: boolean;
    };
    /**
     * @description Création d'une salle. L'identifiant `sal-…` est dérivé du code unique fourni ; le code ne
     *     peut plus être réutilisé.
     */
    RoomCreate: {
      /** @description Code unique de la salle (majuscules, chiffres et tirets). */
      code: string;
      label: string;
      building: string;
      floor: number;
      type: components['schemas']['RoomType'];
      capacity: number;
      examCapacity: number;
      equipment: components['schemas']['Equipment'][];
      accessible: boolean;
      /** @description `true` par défaut : salle en service. */
      active?: boolean;
    };
    /**
     * @description Modification partielle d'une salle ; seuls les champs fournis sont modifiés. Le code peut
     *     changer, mais l'identifiant `sal-…` reste stable.
     */
    RoomUpdate: {
      code?: string;
      label?: string;
      building?: string;
      floor?: number;
      type?: components['schemas']['RoomType'];
      capacity?: number;
      examCapacity?: number;
      equipment?: components['schemas']['Equipment'][];
      accessible?: boolean;
      active?: boolean;
    };
    /** @example imp-0001 */
    ImportJobId: string;
    /**
     * @description `partial` : appliquer les lignes valides ; `atomic` : tout ou rien.
     * @default partial
     * @enum {string}
     */
    ImportMode: 'partial' | 'atomic';
    /**
     * @description `pending` : en cours ; `completed` : terminé ; `failed` : échec atomique.
     * @enum {string}
     */
    ImportJobStatus: 'pending' | 'completed' | 'failed';
    /** @description Erreur rattachée à une ligne du fichier source. */
    ImportRowError: {
      /** @description Numéro de ligne du fichier (l'en-tête est la ligne 1). */
      line: number;
      /** @description Nom de colonne concerné, ou chaîne vide pour une erreur de ligne. */
      column: string;
      /**
       * @description Code stable documenté dans `docs/import-etudiants.md`.
       * @enum {string}
       */
      code:
        | 'REQUIRED'
        | 'FORMAT'
        | 'NOT_ALLOWED'
        | 'INCOMPLETE_ROW'
        | 'TOO_MANY_COLUMNS'
        | 'REGISTRATION_YEAR_MISMATCH'
        | 'DUPLICATE_IN_FILE'
        | 'ACADEMIC_YEAR_NOT_FOUND'
        | 'COHORT_NOT_FOUND'
        | 'COHORT_YEAR_MISMATCH'
        | 'GROUP_NOT_FOUND'
        | 'GROUP_COHORT_MISMATCH'
        | 'EMAIL_CONFLICT'
        | 'UNEXPECTED';
      message: string;
    };
    ImportReport: {
      id: components['schemas']['ImportJobId'];
      fileName: string;
      dryRun: boolean;
      mode: components['schemas']['ImportMode'];
      status: components['schemas']['ImportJobStatus'];
      totalRows: number;
      createdRows: number;
      updatedRows: number;
      skippedRows: number;
      errorCount: number;
      errors: components['schemas']['ImportRowError'][];
      /** Format: date-time */
      createdAt: string;
      /** Format: date-time */
      finishedAt: string | null;
    };
    ImportReportEnvelope: {
      data: components['schemas']['ImportReport'];
    };
    Notification: {
      id: components['schemas']['NotificationId'];
      /** @description Identifiant de la personne destinataire. */
      recipientId: string;
      /** @description Identifiant de la personne expéditrice. */
      senderId: string;
      /** @description Type fonctionnel de la notification. */
      type: string;
      title: string;
      body: string;
      /** @description Données structurées optionnelles. */
      metadata?: {
        [key: string]: unknown;
      } | null;
      /** @description Date de lecture, ou `null` si non lue. */
      readAt: string | null;
      /** Format: date-time */
      createdAt: string;
    };
    NotificationCreate: {
      /** @description Identifiant de la personne destinataire. */
      recipientId: string;
      type: string;
      title: string;
      body: string;
      /** @description Données structurées optionnelles. */
      metadata?: {
        [key: string]: unknown;
      };
    };
    NotificationPage: {
      data: components['schemas']['Notification'][];
      pagination: components['schemas']['Pagination'];
    };
    /** @enum {string} */
    FileMimeType:
      | 'application/pdf'
      | 'image/png'
      | 'image/jpeg'
      | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      | 'text/plain';
    FileCreate: {
      /** @description Nom du fichier (nettoyé, sans chemin). */
      fileName: string;
      mimeType: components['schemas']['FileMimeType'];
      /** @description Contenu encodé en base64 (5 Mo au plus une fois décodé). */
      contentBase64: string;
    };
    FileObject: {
      id: components['schemas']['FileId'];
      /** @description Identifiant du déposant. */
      ownerId: string;
      fileName: string;
      mimeType: string;
      /** @description Taille en octets. */
      size: number;
      /** @description Empreinte SHA-256 du contenu. */
      sha256: string;
      /** Format: date-time */
      createdAt: string;
    };
    Pagination: {
      page: number;
      pageSize: number;
      totalItems: number;
      totalPages: number;
    };
    StudentPage: {
      data: components['schemas']['Student'][];
      pagination: components['schemas']['Pagination'];
    };
    TeacherPage: {
      data: components['schemas']['Teacher'][];
      pagination: components['schemas']['Pagination'];
    };
    CohortPage: {
      data: components['schemas']['Cohort'][];
      pagination: components['schemas']['Pagination'];
    };
    RoomPage: {
      data: components['schemas']['Room'][];
      pagination: components['schemas']['Pagination'];
    };
    fieldError: {
      /** @description Chemin du champ, notation pointée (ex. « period.start », « students[2].id », « query.page »). */
      path: string;
      /** @description Règle violée : REQUIRED, TYPE, FORMAT, MIN_LENGTH, MAX_LENGTH, MINIMUM, MAXIMUM, NOT_ALLOWED, ou une règle métier en majuscules. */
      rule: string;
      /** @description Message en français pour ce champ, affichable sous le champ du formulaire. */
      message: string;
    };
    /** @description Identifiant de la requête, repris de l'en-tête X-Request-Id (ajouté par Caddy ou par l'application hôte) et des journaux du serveur, pour le support. */
    requestId: string;
    /** Détail d'une erreur de validation */
    validationDetail: {
      /** @description Une entrée par champ invalide. */
      fields: components['schemas']['fieldError'][];
      requestId?: components['schemas']['requestId'];
    };
    /** Détail réduit à l'identifiant de requête */
    requestIdDetail: {
      requestId: components['schemas']['requestId'];
    };
  };
  responses: {
    /** @description Paramètre de requête ou de chemin invalide. */
    ValidationFailed: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        'application/json': components['schemas']['Error'];
      };
    };
    /** @description Jeton absent, invalide ou expiré (codes réservés à P1). */
    Unauthorized: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        'application/json': components['schemas']['Error'];
      };
    };
    /** @description Aucun rôle du jeton n'autorise cette lecture, ou ressource hors de la portée de l'utilisateur. */
    Forbidden: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        'application/json': components['schemas']['Error'];
      };
    };
    /** @description Identifiant inconnu. */
    NotFound: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        'application/json': components['schemas']['Error'];
      };
    };
    /** @description Doublon sur une clé unique (matricule, e-mail institutionnel, code de salle). */
    Conflict: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        'application/json': components['schemas']['Error'];
      };
    };
    /** @description Erreur interne. */
    InternalError: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        'application/json': components['schemas']['Error'];
      };
    };
  };
  parameters: {
    /** @description Numéro de page, à partir de 1. */
    Page: number;
    /** @description Nombre d'éléments par page. */
    PageSize: number;
    /** @description Recherche texte (nom, prénom, matricule, code, domaine…), insensible à la casse et aux accents. */
    Query: string;
    /** @description Lecture groupée par identifiants, séparés par des virgules (100 au plus). Les identifiants inconnus sont ignorés. */
    Ids: string[];
    /** @description `true` (défaut) : valider et compter sans écrire dans les tables métier. */
    ImportDryRun: boolean;
    /** @description `partial` (défaut) : lignes valides appliquées ; `atomic` : tout ou rien. */
    ImportMode: components['schemas']['ImportMode'];
    /** @description Nom de fichier conservé pour l'audit. */
    ImportFileName: string;
  };
  requestBodies: never;
  headers: never;
  pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
  listStudents: {
    parameters: {
      query?: {
        /** @description Numéro de page, à partir de 1. */
        page?: components['parameters']['Page'];
        /** @description Nombre d'éléments par page. */
        pageSize?: components['parameters']['PageSize'];
        /** @description Recherche texte (nom, prénom, matricule, code, domaine…), insensible à la casse et aux accents. */
        q?: components['parameters']['Query'];
        /** @description Lecture groupée par identifiants, séparés par des virgules (100 au plus). Les identifiants inconnus sont ignorés. */
        ids?: components['parameters']['Ids'];
        /** @description Identifiant de promotion. */
        cohortId?: components['schemas']['CohortId'];
        /** @description Identifiant de groupe. */
        groupId?: components['schemas']['GroupId'];
        departmentId?: components['schemas']['DepartmentId'];
        level?: components['schemas']['Level'];
        /** @description Année universitaire (par défaut, l'année en cours). */
        academicYearId?: components['schemas']['AcademicYearId'];
        /** @description Statut d'inscription (par défaut, tous). */
        status?: components['schemas']['StudentStatus'];
        sort?:
          'lastName' | '-lastName' | 'registrationNumber' | '-registrationNumber' | 'id' | '-id';
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Page d'étudiants. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['StudentPage'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  createStudent: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['StudentCreate'];
      };
    };
    responses: {
      /** @description Étudiant créé. */
      201: {
        headers: {
          /** @description URL de la fiche créée. */
          Location?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Student'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      409: components['responses']['Conflict'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  getStudent: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        studentId: components['schemas']['StudentId'];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Fiche étudiant. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Student'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      404: components['responses']['NotFound'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  updateStudent: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        studentId: components['schemas']['StudentId'];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['StudentUpdate'];
      };
    };
    responses: {
      /** @description Étudiant modifié. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Student'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      404: components['responses']['NotFound'];
      409: components['responses']['Conflict'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  listTeachers: {
    parameters: {
      query?: {
        /** @description Numéro de page, à partir de 1. */
        page?: components['parameters']['Page'];
        /** @description Nombre d'éléments par page. */
        pageSize?: components['parameters']['PageSize'];
        /** @description Recherche texte (nom, prénom, matricule, code, domaine…), insensible à la casse et aux accents. */
        q?: components['parameters']['Query'];
        /** @description Lecture groupée par identifiants, séparés par des virgules (100 au plus). Les identifiants inconnus sont ignorés. */
        ids?: components['parameters']['Ids'];
        departmentId?: components['schemas']['DepartmentId'];
        grade?: components['schemas']['Grade'];
        employmentStatus?: components['schemas']['EmploymentStatus'];
        /** @description Par défaut, seuls les enseignants actifs. */
        active?: boolean;
        sort?: 'lastName' | '-lastName' | 'id' | '-id';
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Page d'enseignants. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['TeacherPage'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  createTeacher: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['TeacherCreate'];
      };
    };
    responses: {
      /** @description Enseignant créé. */
      201: {
        headers: {
          /** @description URL de la fiche créée. */
          Location?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Teacher'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      409: components['responses']['Conflict'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  getTeacher: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        teacherId: components['schemas']['TeacherId'];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Fiche enseignant. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Teacher'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      404: components['responses']['NotFound'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  updateTeacher: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        teacherId: components['schemas']['TeacherId'];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['TeacherUpdate'];
      };
    };
    responses: {
      /** @description Enseignant modifié. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Teacher'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      404: components['responses']['NotFound'];
      409: components['responses']['Conflict'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  listCohorts: {
    parameters: {
      query?: {
        /** @description Numéro de page, à partir de 1. */
        page?: components['parameters']['Page'];
        /** @description Nombre d'éléments par page. */
        pageSize?: components['parameters']['PageSize'];
        /** @description Lecture groupée par identifiants, séparés par des virgules (100 au plus). Les identifiants inconnus sont ignorés. */
        ids?: components['parameters']['Ids'];
        academicYearId?: components['schemas']['AcademicYearId'];
        departmentId?: components['schemas']['DepartmentId'];
        level?: components['schemas']['Level'];
        cycle?: components['schemas']['Cycle'];
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Page de promotions. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CohortPage'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  getCohort: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        cohortId: components['schemas']['CohortId'];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Promotion. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Cohort'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      404: components['responses']['NotFound'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  listRooms: {
    parameters: {
      query?: {
        /** @description Numéro de page, à partir de 1. */
        page?: components['parameters']['Page'];
        /** @description Nombre d'éléments par page. */
        pageSize?: components['parameters']['PageSize'];
        /** @description Recherche texte (nom, prénom, matricule, code, domaine…), insensible à la casse et aux accents. */
        q?: components['parameters']['Query'];
        /** @description Lecture groupée par identifiants, séparés par des virgules (100 au plus). Les identifiants inconnus sont ignorés. */
        ids?: components['parameters']['Ids'];
        type?: components['schemas']['RoomType'];
        /** @description Bâtiment, par exemple `Bloc C`. */
        building?: string;
        /** @description Capacité minimale (places assises). */
        minCapacity?: number;
        /** @description Équipements exigés (tous doivent être présents), séparés par des virgules. */
        equipment?: components['schemas']['Equipment'][];
        /** @description Uniquement les salles accessibles aux personnes à mobilité réduite. */
        accessible?: boolean;
        /** @description Par défaut, seules les salles en service. */
        active?: boolean;
        sort?: 'code' | '-code' | 'capacity' | '-capacity';
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Page de salles. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['RoomPage'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  createRoom: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['RoomCreate'];
      };
    };
    responses: {
      /** @description Salle créée. */
      201: {
        headers: {
          /** @description URL de la fiche créée. */
          Location?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Room'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      409: components['responses']['Conflict'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  getRoom: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        roomId: components['schemas']['RoomId'];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Salle. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Room'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      404: components['responses']['NotFound'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  updateRoom: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        roomId: components['schemas']['RoomId'];
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['RoomUpdate'];
      };
    };
    responses: {
      /** @description Salle modifiée. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Room'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      404: components['responses']['NotFound'];
      409: components['responses']['Conflict'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  listDepartments: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Départements. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            data: components['schemas']['Department'][];
          };
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      500: components['responses']['InternalError'];
    };
  };
  getDepartment: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        departmentId: components['schemas']['DepartmentId'];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Département. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Department'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      404: components['responses']['NotFound'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  listAcademicYears: {
    parameters: {
      query?: {
        status?: components['schemas']['AcademicYearStatus'];
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Années universitaires. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            data: components['schemas']['AcademicYear'][];
          };
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  getAcademicYear: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        academicYearId: components['schemas']['AcademicYearId'];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Année universitaire. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AcademicYear'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      404: components['responses']['NotFound'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  importStudentsCsv: {
    parameters: {
      query?: {
        /** @description `true` (défaut) : valider et compter sans écrire dans les tables métier. */
        dryRun?: components['parameters']['ImportDryRun'];
        /** @description `partial` (défaut) : lignes valides appliquées ; `atomic` : tout ou rien. */
        mode?: components['parameters']['ImportMode'];
        /** @description Nom de fichier conservé pour l'audit. */
        fileName?: components['parameters']['ImportFileName'];
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'text/csv': string;
      };
    };
    responses: {
      /** @description Rapport d'import (dry-run, application partielle ou échec atomique). */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ImportReportEnvelope'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  getImportReport: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        importId: components['schemas']['ImportJobId'];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Rapport d'import enregistré. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ImportReportEnvelope'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      404: components['responses']['NotFound'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  listNotifications: {
    parameters: {
      query?: {
        /** @description Numéro de page, à partir de 1. */
        page?: components['parameters']['Page'];
        /** @description Nombre d'éléments par page. */
        pageSize?: components['parameters']['PageSize'];
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Page de notifications de l'appelant. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['NotificationPage'];
        };
      };
      401: components['responses']['Unauthorized'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  createNotification: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['NotificationCreate'];
      };
    };
    responses: {
      /** @description Notification créée. */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Notification'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  markNotificationRead: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description Identifiant de la notification (`not-XXXX`). */
        notificationId: components['schemas']['NotificationId'];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Notification marquée comme lue. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Notification'];
        };
      };
      401: components['responses']['Unauthorized'];
      404: components['responses']['NotFound'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  uploadFile: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['FileCreate'];
      };
    };
    responses: {
      /** @description Fichier déposé. */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['FileObject'];
        };
      };
      401: components['responses']['Unauthorized'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  getFileMetadata: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description Identifiant du fichier (`fil-XXXX`). */
        fileId: components['schemas']['FileId'];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Métadonnées du fichier. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['FileObject'];
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      404: components['responses']['NotFound'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  deleteFile: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description Identifiant du fichier (`fil-XXXX`). */
        fileId: components['schemas']['FileId'];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Fichier supprimé logiquement. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      404: components['responses']['NotFound'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
  getFileContent: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        /** @description Identifiant du fichier (`fil-XXXX`). */
        fileId: components['schemas']['FileId'];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Contenu binaire du fichier. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/octet-stream': string;
        };
      };
      401: components['responses']['Unauthorized'];
      403: components['responses']['Forbidden'];
      404: components['responses']['NotFound'];
      422: components['responses']['ValidationFailed'];
      500: components['responses']['InternalError'];
    };
  };
}
