import type {
  AcademicYear as ContractAcademicYear,
  Cohort as ContractCohort,
  Department as ContractDepartment,
  Group as ContractGroup,
  Room as ContractRoom,
  Student as ContractStudent,
  Teacher as ContractTeacher,
} from '@estin/core-data-contracts';
import type {
  AcademicYearStatus as PrismaAcademicYearStatus,
  Cycle as PrismaCycle,
  EmploymentStatus as PrismaEmploymentStatus,
  Equipment as PrismaEquipment,
  Grade as PrismaGrade,
  Level as PrismaLevel,
  RoomType as PrismaRoomType,
  Sex as PrismaSex,
  StudentStatus as PrismaStudentStatus,
  TeacherTitle as PrismaTeacherTitle,
} from '../generated/prisma/enums.js';

/**
 * Conversion base → contrat.
 *
 * Deux énumérations diffèrent volontairement entre PostgreSQL et le contrat :
 * - `Level` est stocké `L1CP`…`L3CS` (identifiants TypeScript valides) mais exposé `1CP`…`3CS` ;
 * - `TeacherTitle.M` est stocké `M` mais exposé `M.`.
 * Tous les autres champs sont identiques. Les mappers sont l'unique endroit où ces conversions
 * existent : les contrôleurs ne manipulent jamais les lignes Prisma.
 */

const LEVEL_TO_CONTRACT: Record<PrismaLevel, ContractStudent['level']> = {
  L1CP: '1CP',
  L2CP: '2CP',
  L1CS: '1CS',
  L2CS: '2CS',
  L3CS: '3CS',
};

const CONTRACT_TO_LEVEL: Record<ContractStudent['level'], PrismaLevel> = {
  '1CP': 'L1CP',
  '2CP': 'L2CP',
  '1CS': 'L1CS',
  '2CS': 'L2CS',
  '3CS': 'L3CS',
};

const TITLE_TO_CONTRACT: Record<PrismaTeacherTitle, ContractTeacher['title']> = {
  Pr: 'Pr',
  Dr: 'Dr',
  M: 'M.',
  Mme: 'Mme',
};

const CONTRACT_TO_TITLE: Record<ContractTeacher['title'], PrismaTeacherTitle> = {
  Pr: 'Pr',
  Dr: 'Dr',
  'M.': 'M',
  Mme: 'Mme',
};

export function levelToContract(level: PrismaLevel): ContractStudent['level'] {
  return LEVEL_TO_CONTRACT[level];
}

export function levelToPrisma(level: ContractStudent['level']): PrismaLevel {
  return CONTRACT_TO_LEVEL[level];
}

export function titleToPrisma(title: ContractTeacher['title']): PrismaTeacherTitle {
  return CONTRACT_TO_TITLE[title];
}

/** `Date` PostgreSQL (`@db.Date`, minuit UTC) → `YYYY-MM-DD` du contrat. */
export function toDateString(value: Date): string {
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, '0');
  const day = String(value.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface StudentIdentityRecord {
  readonly id: string;
  readonly registrationNumber: string;
  readonly lastName: string;
  readonly firstName: string;
  readonly lastNameAr: string | null;
  readonly firstNameAr: string | null;
  readonly sex: PrismaSex;
  readonly birthDate: Date;
  readonly birthPlace: string;
  readonly institutionalEmail: string;
  readonly entryYear: number;
}

export interface StudentEnrollmentRecord {
  readonly academicYearId: string;
  readonly cohortId: string;
  readonly groupId: string;
  readonly status: PrismaStudentStatus;
  readonly cohort: {
    readonly level: PrismaLevel;
    readonly departmentId: string;
  };
}

/** Projette l'inscription annuelle dans la fiche étudiant exposée par le contrat. */
export function mapStudent(
  student: StudentIdentityRecord,
  enrollment: StudentEnrollmentRecord,
): ContractStudent {
  return {
    id: student.id,
    registrationNumber: student.registrationNumber,
    lastName: student.lastName,
    firstName: student.firstName,
    ...(student.lastNameAr ? { lastNameAr: student.lastNameAr } : {}),
    ...(student.firstNameAr ? { firstNameAr: student.firstNameAr } : {}),
    sex: student.sex,
    birthDate: toDateString(student.birthDate),
    birthPlace: student.birthPlace,
    institutionalEmail: student.institutionalEmail,
    cohortId: enrollment.cohortId,
    groupId: enrollment.groupId,
    level: levelToContract(enrollment.cohort.level),
    departmentId: enrollment.cohort.departmentId,
    academicYearId: enrollment.academicYearId,
    entryYear: student.entryYear,
    status: enrollment.status,
  };
}

export interface TeacherRecord {
  readonly id: string;
  readonly staffNumber: string;
  readonly title: PrismaTeacherTitle;
  readonly lastName: string;
  readonly firstName: string;
  readonly lastNameAr: string | null;
  readonly firstNameAr: string | null;
  readonly sex: PrismaSex;
  readonly institutionalEmail: string;
  readonly departmentId: string;
  readonly grade: PrismaGrade;
  readonly employmentStatus: PrismaEmploymentStatus;
  readonly domains: string[];
  readonly active: boolean;
}

export function mapTeacher(teacher: TeacherRecord): ContractTeacher {
  return {
    id: teacher.id,
    staffNumber: teacher.staffNumber,
    title: TITLE_TO_CONTRACT[teacher.title],
    lastName: teacher.lastName,
    firstName: teacher.firstName,
    ...(teacher.lastNameAr ? { lastNameAr: teacher.lastNameAr } : {}),
    ...(teacher.firstNameAr ? { firstNameAr: teacher.firstNameAr } : {}),
    sex: teacher.sex,
    institutionalEmail: teacher.institutionalEmail,
    departmentId: teacher.departmentId,
    grade: teacher.grade,
    employmentStatus: teacher.employmentStatus,
    domains: teacher.domains,
    active: teacher.active,
  };
}

export interface DepartmentRecord {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly headTeacherId: string | null;
}

export function mapDepartment(department: DepartmentRecord): ContractDepartment {
  return {
    id: department.id,
    code: department.code,
    name: department.name,
    headTeacherId: department.headTeacherId,
  };
}

export interface SemesterRecord {
  readonly number: number;
  readonly startDate: Date;
  readonly endDate: Date;
}

export interface AcademicYearRecord {
  readonly id: string;
  readonly label: string;
  readonly startDate: Date;
  readonly endDate: Date;
  readonly status: PrismaAcademicYearStatus;
  readonly semesters: readonly SemesterRecord[];
}

export function mapAcademicYear(year: AcademicYearRecord): ContractAcademicYear {
  return {
    id: year.id,
    label: year.label,
    startDate: toDateString(year.startDate),
    endDate: toDateString(year.endDate),
    status: year.status,
    semesters: [...year.semesters]
      .sort((a, b) => a.number - b.number)
      .map((semester) => ({
        number: semester.number as 1 | 2,
        startDate: toDateString(semester.startDate),
        endDate: toDateString(semester.endDate),
      })),
  };
}

export interface GroupRecord {
  readonly id: string;
  readonly code: string;
  readonly label: string;
}

export function mapGroup(group: GroupRecord): ContractGroup {
  return { id: group.id, code: group.code, label: group.label };
}

export interface CohortRecord {
  readonly id: string;
  readonly code: string;
  readonly label: string;
  readonly level: PrismaLevel;
  readonly cycle: PrismaCycle;
  readonly departmentId: string;
  readonly academicYearId: string;
  readonly groups: readonly GroupRecord[];
  readonly _count?: { readonly enrollments: number };
}

export function mapCohort(cohort: CohortRecord): ContractCohort {
  return {
    id: cohort.id,
    code: cohort.code,
    label: cohort.label,
    level: levelToContract(cohort.level),
    cycle: cohort.cycle,
    departmentId: cohort.departmentId,
    academicYearId: cohort.academicYearId,
    groups: [...cohort.groups]
      .sort((a, b) => a.code.localeCompare(b.code, 'fr', { numeric: true }))
      .map(mapGroup),
    studentCount: cohort._count?.enrollments ?? 0,
  };
}

export interface RoomRecord {
  readonly id: string;
  readonly code: string;
  readonly label: string;
  readonly building: string;
  readonly floor: number;
  readonly type: PrismaRoomType;
  readonly capacity: number;
  readonly examCapacity: number;
  readonly equipment: PrismaEquipment[];
  readonly accessible: boolean;
  readonly active: boolean;
}

export function mapRoom(room: RoomRecord): ContractRoom {
  return {
    id: room.id,
    code: room.code,
    label: room.label,
    building: room.building,
    floor: room.floor,
    type: room.type,
    capacity: room.capacity,
    examCapacity: room.examCapacity,
    equipment: room.equipment,
    accessible: room.accessible,
    active: room.active,
  };
}
