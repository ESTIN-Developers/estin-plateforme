import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import type { Room, Student, Teacher } from '@estin/core-data-contracts';
import type { Caller } from '../common/caller.js';
import { specialtyOfStudent, type ReferenceData } from '../reference/reference-data.js';

type Fields<T> = Partial<T> & { id: string };

function pick<T>(items: Map<string, T>, ids: Iterable<string>): Map<string, T> {
  return new Map(
    [...new Set(ids)].flatMap((id) => {
      const item = items.get(id);
      return item ? [[id, item] as const] : [];
    }),
  );
}

/** Référentiel en mémoire, vide au départ : une personne absente est inconnue. */
export class FakeReferenceData implements Pick<ReferenceData, keyof ReferenceData> {
  private readonly studentsById = new Map<string, Student>();
  private readonly teachersById = new Map<string, Teacher>();
  private readonly roomsById = new Map<string, Room>();
  /** Simule une panne du noyau : toute lecture répond 503. */
  down = false;

  addStudent(fields: Fields<Student>): void {
    this.studentsById.set(fields.id, {
      lastName: `Nom ${fields.id}`,
      firstName: 'Prénom',
      level: '3CS',
      departmentId: 'dep-0002',
      ...fields,
    } as Student);
  }

  addTeacher(fields: Fields<Teacher>): void {
    this.teachersById.set(fields.id, {
      title: 'Dr',
      lastName: `Nom ${fields.id}`,
      firstName: 'Prénom',
      departmentId: 'dep-0002',
      active: true,
      ...fields,
    } as Teacher);
  }

  addRoom(fields: Fields<Room>): void {
    this.roomsById.set(fields.id, {
      code: fields.id.toUpperCase(),
      label: `Salle ${fields.id}`,
      active: true,
      ...fields,
    } as Room);
  }

  reset(): void {
    this.studentsById.clear();
    this.teachersById.clear();
    this.roomsById.clear();
    this.down = false;
  }

  student(_caller: Caller, id: string) {
    return this.answer(() => this.studentsById.get(id) ?? null);
  }
  async specialtyOf(caller: Caller) {
    const student = await this.student(caller, caller.personId);
    return student && specialtyOfStudent(student);
  }
  students(_caller: Caller, ids: Iterable<string>) {
    return this.answer(() => pick(this.studentsById, ids));
  }
  studentsOfLevel(_caller: Caller, level: string) {
    return this.answer(() => [...this.studentsById.values()].filter((s) => s.level === level));
  }
  teachers(_caller: Caller, ids: Iterable<string>) {
    return this.answer(() => pick(this.teachersById, ids));
  }
  activeTeachers(_caller: Caller) {
    return this.answer(() => [...this.teachersById.values()].filter((t) => t.active));
  }
  room(_caller: Caller, id: string) {
    return this.answer(() => this.roomsById.get(id) ?? null);
  }
  rooms(_caller: Caller, ids: Iterable<string>) {
    return this.answer(() => pick(this.roomsById, ids));
  }

  private async answer<T>(read: () => T): Promise<T> {
    if (this.down) throw ApiException.fromCatalogue(ErrorCode.SERVICE_UNAVAILABLE);
    return Promise.resolve(read());
  }
}
