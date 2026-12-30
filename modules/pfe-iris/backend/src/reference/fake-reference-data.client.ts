import type {
  AcademicYear,
  Room,
  RoomPage,
  Student,
  StudentPage,
  Teacher,
  TeacherPage,
} from '@estin/core-data-contracts';
import { ReferenceDataClient, type ListStudentsQuery } from './reference-data.client.js';

export class FakeReferenceDataClient extends ReferenceDataClient {
  academicYears: AcademicYear[] = [];
  students: Student[] = [];
  teachers: Teacher[] = [];
  rooms: Room[] = [];
  readonly lastTokens: string[] = [];

  constructor() {
    super();
    this.reset();
  }

  reset(): void {
    this.lastTokens.length = 0;
    this.academicYears = [
      {
        id: 'au-2026-2027',
        label: '2026-2027',
        status: 'current',
        startDate: '2026-09-01',
        endDate: '2027-06-30',
        semesters: [],
      },
    ];
    this.students = [
      {
        id: 'etu-0083',
        registrationNumber: '20220083',
        firstName: 'Lina',
        lastName: 'Ouali',
        sex: 'F',
        institutionalEmail: 'lina.ouali@estin.test',
        departmentId: 'dep-0002',
        cohortId: 'pro-2026-3cs-ia',
        groupId: 'grp-2026-3cs-ia-g1',
        academicYearId: 'au-2026-2027',
        level: '3CS',
        status: 'enrolled',
        entryYear: 2022,
      },
    ];
    this.teachers = [
      {
        id: 'ens-0009',
        staffNumber: 'EMP-0009',
        title: 'Dr',
        firstName: 'Samira',
        lastName: 'Amrani',
        sex: 'F',
        institutionalEmail: 'samira.amrani@estin.test',
        departmentId: 'dep-0002',
        grade: 'MCA',
        employmentStatus: 'permanent',
        domains: ['IA'],
        active: true,
      },
    ];
    this.rooms = [
      {
        id: 'sal-c101',
        code: 'C101',
        label: 'Salle C101',
        building: 'Bloc C',
        floor: 1,
        type: 'computer_lab',
        capacity: 30,
        examCapacity: 15,
        equipment: ['projector'],
        accessible: true,
        active: true,
      },
    ];
  }

  async getCurrentAcademicYear(token: string): Promise<AcademicYear> {
    this.lastTokens.push(token);
    const current = this.academicYears.find((y) => y.status === 'current');
    if (!current) throw new Error('Aucune année courante dans FakeReferenceDataClient.');
    return current;
  }

  async getStudent(token: string, studentId: string): Promise<Student | null> {
    this.lastTokens.push(token);
    return this.students.find((s) => s.id === studentId) ?? null;
  }

  async listStudents(token: string, query: ListStudentsQuery = {}): Promise<StudentPage> {
    this.lastTokens.push(token);
    const needle = query.q?.trim().toLowerCase();
    const filtered = this.students.filter((s) => {
      if (query.level && s.level !== query.level) return false;
      if (query.academicYearId && s.academicYearId !== query.academicYearId) return false;
      if (query.departmentId && s.departmentId !== query.departmentId) return false;
      if (needle) {
        const haystack =
          `${s.id} ${s.firstName} ${s.lastName} ${s.registrationNumber}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const start = (page - 1) * pageSize;
    return {
      data: filtered.slice(start, start + pageSize),
      pagination: {
        page,
        pageSize,
        totalItems: filtered.length,
        totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
      },
    };
  }

  async getTeacher(token: string, teacherId: string): Promise<Teacher | null> {
    this.lastTokens.push(token);
    return this.teachers.find((t) => t.id === teacherId) ?? null;
  }

  async listTeachers(token: string): Promise<TeacherPage> {
    this.lastTokens.push(token);
    return {
      data: [...this.teachers],
      pagination: { page: 1, pageSize: 100, totalItems: this.teachers.length, totalPages: 1 },
    };
  }

  async getRoom(token: string, roomId: string): Promise<Room | null> {
    this.lastTokens.push(token);
    return this.rooms.find((r) => r.id === roomId) ?? null;
  }

  async listRooms(token: string): Promise<RoomPage> {
    this.lastTokens.push(token);
    return {
      data: [...this.rooms],
      pagination: { page: 1, pageSize: 100, totalItems: this.rooms.length, totalPages: 1 },
    };
  }
}
