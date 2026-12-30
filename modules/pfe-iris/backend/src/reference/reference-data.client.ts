import { HttpStatus, Inject, Injectable, Optional } from '@nestjs/common';

export const REFERENCE_DATA_URL = Symbol('PFE_IRIS_REFERENCE_DATA_URL');
import {
  CORE_DATA_API_PREFIX,
  type AcademicYear,
  type Room,
  type RoomPage,
  type Student,
  type StudentPage,
  type Teacher,
  type TeacherPage,
} from '@estin/core-data-contracts';
import { loadConfig } from '../common/config.js';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';

export interface ListStudentsQuery {
  level?: string;
  academicYearId?: string;
  departmentId?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export abstract class ReferenceDataClient {
  abstract getCurrentAcademicYear(token: string): Promise<AcademicYear>;
  abstract getStudent(token: string, studentId: string): Promise<Student | null>;
  abstract listStudents(token: string, query?: ListStudentsQuery): Promise<StudentPage>;
  abstract getTeacher(token: string, teacherId: string): Promise<Teacher | null>;
  abstract listTeachers(token: string): Promise<TeacherPage>;
  abstract getRoom(token: string, roomId: string): Promise<Room | null>;
  abstract listRooms(token: string): Promise<RoomPage>;
}

@Injectable()
export class HttpReferenceDataClient extends ReferenceDataClient {
  private readonly baseUrl: string;

  constructor(@Optional() @Inject(REFERENCE_DATA_URL) baseUrl?: string) {
    super();
    this.baseUrl = (baseUrl ?? loadConfig().coreDataUrl).replace(/\/+$/, '');
  }

  private async requestJson<T>(token: string, path: string): Promise<T | null> {
    const url = `${this.baseUrl}${CORE_DATA_API_PREFIX}${path}`;
    let response: Response;
    try {
      response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
    } catch {
      throw pfeIrisError(
        HttpStatus.SERVICE_UNAVAILABLE,
        PfeIrisErrorCode.REFERENCE_UNAVAILABLE,
        'Le référentiel P2 est momentanément indisponible.',
      );
    }

    if (response.status === 404) return null;
    if (!response.ok) {
      throw pfeIrisError(
        HttpStatus.SERVICE_UNAVAILABLE,
        PfeIrisErrorCode.REFERENCE_UNAVAILABLE,
        'Impossible de consulter le référentiel P2.',
      );
    }
    return (await response.json()) as T;
  }

  async getCurrentAcademicYear(token: string): Promise<AcademicYear> {
    const page = await this.requestJson<{ data: AcademicYear[] }>(token, '/academic-years');
    const current = page?.data.find((year) => year.status === 'current');
    if (!current) {
      throw pfeIrisError(
        HttpStatus.SERVICE_UNAVAILABLE,
        PfeIrisErrorCode.REFERENCE_UNAVAILABLE,
        "Aucune année universitaire courante n'est définie dans le référentiel.",
      );
    }
    return current;
  }

  async getStudent(token: string, studentId: string): Promise<Student | null> {
    const envelope = await this.requestJson<{ data: Student }>(
      token,
      `/students/${encodeURIComponent(studentId)}`,
    );
    return envelope?.data ?? null;
  }

  async listStudents(token: string, query: ListStudentsQuery = {}): Promise<StudentPage> {
    const params = new URLSearchParams();
    if (query.level) params.set('level', query.level);
    if (query.academicYearId) params.set('academicYearId', query.academicYearId);
    if (query.departmentId) params.set('departmentId', query.departmentId);
    if (query.q) params.set('q', query.q);
    if (query.page) params.set('page', String(query.page));
    if (query.pageSize) params.set('pageSize', String(query.pageSize));
    const qs = params.toString();
    const page = await this.requestJson<StudentPage>(token, `/students${qs ? `?${qs}` : ''}`);
    if (!page) {
      throw pfeIrisError(
        HttpStatus.SERVICE_UNAVAILABLE,
        PfeIrisErrorCode.REFERENCE_UNAVAILABLE,
        'Impossible de lister les étudiants du référentiel.',
      );
    }
    return page;
  }

  async getTeacher(token: string, teacherId: string): Promise<Teacher | null> {
    const envelope = await this.requestJson<{ data: Teacher }>(
      token,
      `/teachers/${encodeURIComponent(teacherId)}`,
    );
    return envelope?.data ?? null;
  }

  async listTeachers(token: string): Promise<TeacherPage> {
    const page = await this.requestJson<TeacherPage>(token, '/teachers?pageSize=100');
    if (!page) {
      throw pfeIrisError(
        HttpStatus.SERVICE_UNAVAILABLE,
        PfeIrisErrorCode.REFERENCE_UNAVAILABLE,
        'Impossible de lister les enseignants du référentiel.',
      );
    }
    return page;
  }

  async getRoom(token: string, roomId: string): Promise<Room | null> {
    const envelope = await this.requestJson<{ data: Room }>(
      token,
      `/rooms/${encodeURIComponent(roomId)}`,
    );
    return envelope?.data ?? null;
  }

  async listRooms(token: string): Promise<RoomPage> {
    const page = await this.requestJson<RoomPage>(token, '/rooms?pageSize=100');
    if (!page) {
      throw pfeIrisError(
        HttpStatus.SERVICE_UNAVAILABLE,
        PfeIrisErrorCode.REFERENCE_UNAVAILABLE,
        'Impossible de lister les salles du référentiel.',
      );
    }
    return page;
  }
}
