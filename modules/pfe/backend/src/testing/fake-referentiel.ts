import type { RoomType } from '@estin/core-data-contracts';
import {
  type Lookup,
  isPersonId,
  isRoomId,
  isStudentId,
  isTeacherId,
  type Person,
  type ReferentielClient,
  type Room,
  type RoomFilter,
  type Student,
  type StudentFilter,
  type Teacher,
} from '../referentiel/referentiel.client.js';

/** Année universitaire en cours par défaut du faux référentiel (celle du jeu de données de P2). */
export const FAKE_CURRENT_ACADEMIC_YEAR = 'au-2026-2027';

/** Salle semée : celle du référentiel, plus son type (filtre `type` de `listRooms`), jamais renvoyé. */
export type FakeRoom = Room & { type?: RoomType };

export interface FakeReferentielData {
  people?: Person[];
  /** Salles en service : `getRooms` et `listRooms` (seules les `sal-…` sont listées, comme avec P2). */
  rooms?: FakeRoom[];
  /** Fiches étudiants ; chacune est aussi une personne (getPeople) ; `listStudents` les liste. */
  students?: Student[];
  /** Enseignants avec leurs domaines (getTeachers) ; chacun est aussi une personne (getPeople). */
  teachers?: Teacher[];
}

/**
 * Référentiel en mémoire, à la place de ReferentielClient dans les tests (createPfeTestApp) :
 * même interface, aucun appel réseau. Un identifiant absent donne `null`, comme avec P2.
 *
 * Même routage par préfixe que le vrai client (fonctions partagées avec referentiel.client.ts) :
 * `getPeople` ne résout que `etu-…`/`ens-…` (`adm-…` et tout autre préfixe : `null`, même si le test
 * les a semés), `getRooms` que `sal-…`, `getStudent` et `getStudents` que `etu-…`, `getTeachers` que
 * `ens-…` ;
 * `listRooms` liste les `sal-…` semées, dans l'ordre d'ajout (filtres `minCapacity` et `type`) ;
 * `listStudents` les fiches semées, dans l'ordre d'ajout (filtres `level`, `cohortId`, `status`) ;
 * `listTeachers` les `ens-…` semés par `addTeachers` (tous « en activité »), dans l'ordre d'ajout ;
 * `findTeacher`/`findRoom`/`findStudent` : `found`, `unknown` (préfixe non servi ou non semé) ou
 * `unreachable` ; `findCurrentAcademicYear` : `currentAcademicYearId` (par défaut
 * FAKE_CURRENT_ACADEMIC_YEAR ; `null` : `unknown`) ou `unreachable`.
 *
 * Non modélisé : la portée appliquée par P2 au jeton relayé. En production, un appelant `student`
 * reçoit `null` pour les AUTRES étudiants (liste `/students` interdite aux étudiants) et pour
 * `listStudents` ; ce faux les résout. Aucun écran ni règle ne doit donc compter sur le nom d'un
 * étudiant vu par un autre étudiant : un étudiant lit sa propre fiche par `getStudent` (candidatures).
 *
 * @example
 * const referentiel = new FakeReferentiel({ people: [{ id: 'ens-0010', firstName: 'A', lastName: 'B', email: null }] });
 * referentiel.unavailable = true; // simule P2 injoignable : tout est `null`, les listes (listRooms…) aussi
 */
export class FakeReferentiel implements Pick<
  ReferentielClient,
  | 'getPeople'
  | 'getRooms'
  | 'getStudent'
  | 'getStudents'
  | 'getTeachers'
  | 'listRooms'
  | 'listStudents'
  | 'listTeachers'
  | 'findTeacher'
  | 'findRoom'
  | 'findStudent'
  | 'findCurrentAcademicYear'
> {
  readonly people = new Map<string, Person>();
  readonly rooms = new Map<string, Room>();
  private readonly roomTypes = new Map<string, RoomType>();
  readonly students = new Map<string, Student>();
  readonly teachers = new Map<string, Teacher>();
  /** Année universitaire en cours de P2 (`findCurrentAcademicYear`) ; `null` : aucune année en cours. */
  currentAcademicYearId: string | null = FAKE_CURRENT_ACADEMIC_YEAR;
  /** Simule P2 injoignable : toutes les lectures donnent `null`. */
  unavailable = false;

  constructor(data: FakeReferentielData = {}) {
    this.addPeople(...(data.people ?? []));
    this.addRooms(...(data.rooms ?? []));
    this.addStudents(...(data.students ?? []));
    this.addTeachers(...(data.teachers ?? []));
  }

  addPeople(...people: Person[]): this {
    for (const person of people) this.people.set(person.id, person);
    return this;
  }

  addRooms(...rooms: FakeRoom[]): this {
    for (const { type, ...room } of rooms) {
      this.rooms.set(room.id, room);
      if (type === undefined) this.roomTypes.delete(room.id);
      else this.roomTypes.set(room.id, type);
    }
    return this;
  }

  addStudents(...students: Student[]): this {
    for (const student of students) {
      this.students.set(student.id, student);
      const { id, firstName, lastName, email } = student;
      this.people.set(id, { id, firstName, lastName, email });
    }
    return this;
  }

  addTeachers(...teachers: Teacher[]): this {
    for (const teacher of teachers) {
      this.teachers.set(teacher.id, teacher);
      const { id, firstName, lastName, email } = teacher;
      this.people.set(id, { id, firstName, lastName, email });
    }
    return this;
  }

  async getPeople(ids: string[]): Promise<Map<string, Person | null>> {
    return this.lookup(ids, this.people, isPersonId);
  }

  async getTeachers(ids: string[]): Promise<Map<string, Teacher | null>> {
    return this.lookup(ids, this.teachers, isTeacherId);
  }

  async getRooms(ids: string[]): Promise<Map<string, Room | null>> {
    return this.lookup(ids, this.rooms, isRoomId);
  }

  async listRooms(filter: RoomFilter = {}): Promise<Room[] | null> {
    if (this.unavailable) return null;
    return [...this.rooms.values()].filter(
      (room) =>
        isRoomId(room.id) &&
        (filter.minCapacity === undefined || (room.capacity ?? 0) >= filter.minCapacity) &&
        (filter.type === undefined || this.roomTypes.get(room.id) === filter.type),
    );
  }

  async listStudents(filter: StudentFilter = {}): Promise<Student[] | null> {
    if (this.unavailable) return null;
    return [...this.students.values()].filter(
      (student) =>
        (filter.level === undefined || student.level === filter.level) &&
        (filter.cohortId === undefined || student.cohortId === filter.cohortId) &&
        (filter.status === undefined || student.status === filter.status),
    );
  }

  async listTeachers(): Promise<Teacher[] | null> {
    if (this.unavailable) return null;
    return [...this.teachers.values()].filter((teacher) => isTeacherId(teacher.id));
  }

  async findTeacher(id: string): Promise<Lookup<Teacher>> {
    return this.findOne(id, this.teachers, isTeacherId);
  }

  async findRoom(id: string): Promise<Lookup<Room>> {
    return this.findOne(id, this.rooms, isRoomId);
  }

  async getStudents(ids: string[]): Promise<Map<string, Student | null>> {
    return this.lookup(ids, this.students, isStudentId);
  }

  async getStudent(id: string): Promise<Student | null> {
    if (this.unavailable || !isStudentId(id)) return null;
    return this.students.get(id) ?? null;
  }

  async findStudent(id: string): Promise<Lookup<Student>> {
    return this.findOne(id, this.students, isStudentId);
  }

  async findCurrentAcademicYear(): Promise<Lookup<string>> {
    if (this.unavailable) return { status: 'unreachable' };
    return this.currentAcademicYearId === null
      ? { status: 'unknown' }
      : { status: 'found', value: this.currentAcademicYearId };
  }

  private findOne<T>(
    id: string,
    source: Map<string, T>,
    resolvable: (id: string) => boolean,
  ): Lookup<T> {
    if (!resolvable(id)) return { status: 'unknown' };
    if (this.unavailable) return { status: 'unreachable' };
    const value = source.get(id);
    return value === undefined ? { status: 'unknown' } : { status: 'found', value };
  }

  private lookup<T>(
    ids: string[],
    source: Map<string, T>,
    resolvable: (id: string) => boolean,
  ): Map<string, T | null> {
    return new Map(
      ids
        .filter((id) => id !== '')
        .map((id) => [id, this.unavailable || !resolvable(id) ? null : (source.get(id) ?? null)]),
    );
  }
}
