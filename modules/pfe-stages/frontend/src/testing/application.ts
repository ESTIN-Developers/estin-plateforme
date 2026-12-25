import type { Application } from '../applications/types';
import type { Assignment } from '../assignments/types';
import { subject } from './subject';

export const application = (changes: Partial<Application> = {}): Application => ({
  id: '22222222-2222-4222-8222-222222222222',
  subjectId: subject().id,
  subjectTitle: subject().title,
  subjectStatus: 'approved',
  supervisorId: 'ens-0010',
  studentId: 'etu-0083',
  motivation: 'La sécurité des réseaux est mon projet professionnel.',
  status: 'pending',
  reason: null,
  autoReason: null,
  decidedAt: null,
  createdAt: '2026-11-02T08:00:00.000Z',
  updatedAt: '2026-11-02T08:00:00.000Z',
  ...changes,
});

export const assignment = (changes: Partial<Assignment> = {}): Assignment => ({
  id: '33333333-3333-4333-8333-333333333333',
  studentId: 'etu-0083',
  subjectId: subject().id,
  subjectTitle: subject().title,
  supervisorId: 'ens-0010',
  academicYear: '2026-2027',
  applicationId: application().id,
  status: 'active',
  assignedBy: 'ens-0010',
  reason: null,
  cancelledBy: null,
  cancelledAt: null,
  createdAt: '2026-11-10T08:00:00.000Z',
  ...changes,
});

const person = (id: string, firstName: string, lastName: string) => ({ id, firstName, lastName });
const karim = person('etu-0083', 'Karim', 'Ouali');
const lina = person('etu-0084', 'Lina', 'Haddad');
const meriem = person('ens-0010', 'Meriem', 'Lounis');

const students = (ids: string, data: unknown[]) =>
  [`GET /api/v1/core-data/students?ids=${ids}&pageSize=100`, { data }] as const;
const teachers = (active: boolean, data: unknown[]) =>
  [`GET /api/v1/core-data/teachers?ids=ens-0010&pageSize=100&active=${active}`, { data }] as const;

/** Référentiel des noms de Karim Ouali, Lina Haddad et Meriem Lounis. */
export const NAMES: Record<string, unknown> = Object.fromEntries([
  students('etu-0083', [karim]),
  students('etu-0084', [lina]),
  students('etu-0083,etu-0084', [karim, lina]),
  teachers(true, [meriem]),
  teachers(false, []),
]);
