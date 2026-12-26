// Point d'entrée de @estin/core-data-contracts : types générés du contrat du référentiel
// (contracts/referentiel.openapi.yaml) et quelques constantes partagées.
import type { components } from './generated/referentiel.js';

export type { components, operations, paths } from './generated/referentiel.js';

type Schemas = components['schemas'];

export type Student = Schemas['Student'];
export type Teacher = Schemas['Teacher'];
export type Department = Schemas['Department'];
export type AcademicYear = Schemas['AcademicYear'];
export type Cohort = Schemas['Cohort'];
export type Group = Schemas['Group'];
export type Room = Schemas['Room'];
export type Pagination = Schemas['Pagination'];
export type StudentPage = Schemas['StudentPage'];
export type TeacherPage = Schemas['TeacherPage'];
export type CohortPage = Schemas['CohortPage'];
export type RoomPage = Schemas['RoomPage'];
export type Level = Schemas['Level'];
export type StudentStatus = Schemas['StudentStatus'];
export type Grade = Schemas['Grade'];
export type RoomType = Schemas['RoomType'];
export type Equipment = Schemas['Equipment'];
export type EnrollmentInput = Schemas['EnrollmentInput'];
export type StudentCreate = Schemas['StudentCreate'];
export type StudentUpdate = Schemas['StudentUpdate'];
export type TeacherCreate = Schemas['TeacherCreate'];
export type TeacherUpdate = Schemas['TeacherUpdate'];
export type RoomCreate = Schemas['RoomCreate'];
export type RoomUpdate = Schemas['RoomUpdate'];
export type Notification = Schemas['Notification'];
export type NotificationCreate = Schemas['NotificationCreate'];
export type NotificationPage = Schemas['NotificationPage'];
export type FileObject = Schemas['FileObject'];
export type FileCreate = Schemas['FileCreate'];
export type FileMimeType = Schemas['FileMimeType'];

/** Préfixe de toutes les routes du référentiel. */
export const CORE_DATA_API_PREFIX = '/api/v1/core-data';

/** Formats des identifiants du référentiel (ADR-0004). À utiliser pour valider une référence stockée. */
export const CORE_DATA_ID_PATTERNS = {
  student: /^etu-[0-9]{4}$/,
  teacher: /^ens-[0-9]{4}$/,
  department: /^dep-[0-9]{4}$/,
  academicYear: /^au-[0-9]{4}-[0-9]{4}$/,
  cohort: /^pro-[0-9]{4}-[0-9][a-z]{2}(-[a-z]{2,10})?$/,
  group: /^grp-[0-9]{4}-[0-9][a-z]{2}(-[a-z]{2,10})?-g[0-9]{1,2}$/,
  room: /^sal-[a-z0-9-]{2,20}$/,
  file: /^fil-[0-9]{4}$/,
} as const;
