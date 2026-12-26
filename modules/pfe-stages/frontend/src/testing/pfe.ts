import type { Defense, DefenseSlot } from '../defenses/types';
import type { DocumentType, DocumentVersion, PfeFile } from '../files/types';

export const FILE_ID = '22222222-2222-4222-8222-222222222222';
export const DEFENSE_ID = '33333333-3333-4333-8333-333333333333';

export const version = (
  type: DocumentType,
  changes: Partial<DocumentVersion> = {},
): DocumentVersion => ({
  id: `version-${type}`,
  type,
  version: 1,
  fileName: `${type}.pdf`,
  size: 1_500_000,
  sha256: 'a'.repeat(64),
  uploadedBy: type === 'authorization' ? 'ens-0010' : 'etu-0083',
  createdAt: '2027-05-02T08:00:00.000Z',
  ...changes,
});

export const pfeFile = (changes: Partial<PfeFile> = {}): PfeFile => ({
  id: FILE_ID,
  studentId: 'etu-0083',
  subjectId: '11111111-1111-4111-8111-111111111111',
  subjectTitle: 'Détection d’intrusions',
  supervisorId: 'ens-0010',
  academicYear: '2026-2027',
  status: 'incomplete',
  missingDocuments: ['authorization', 'thesis', 'plagiarism_report'],
  documents: [],
  defenseId: null,
  assignedAt: '2026-11-20T08:00:00.000Z',
  ...changes,
});

export const completeFile = (changes: Partial<PfeFile> = {}): PfeFile =>
  pfeFile({
    status: 'complete',
    missingDocuments: [],
    documents: [version('authorization'), version('thesis'), version('plagiarism_report')],
    ...changes,
  });

/** Une plage de 09:00 à 10:30 à Alger ; `year` la place dans le passé ou dans l'avenir. */
export const slot = (changes: Partial<DefenseSlot> = {}, year = 2099): DefenseSlot => ({
  id: 'slot-1',
  roomId: 'sal-b101',
  startsAt: `${year}-06-20T08:00:00.000Z`,
  endsAt: `${year}-06-20T09:30:00.000Z`,
  defenseId: null,
  ...changes,
});

export const defense = (changes: Partial<Defense> = {}): Defense => ({
  id: DEFENSE_ID,
  assignmentId: FILE_ID,
  studentId: 'etu-0083',
  supervisorId: 'ens-0010',
  subjectId: '11111111-1111-4111-8111-111111111111',
  subjectTitle: 'Détection d’intrusions',
  academicYear: '2026-2027',
  status: 'scheduled',
  slot: slot({ defenseId: DEFENSE_ID }),
  examiners: [
    { teacherId: 'ens-0009', role: 'president' },
    { teacherId: 'ens-0011', role: 'member' },
  ],
  scheduledBy: 'adm-0001',
  heldAt: null,
  archivedAt: null,
  report: null,
  createdAt: '2026-10-01T08:00:00.000Z',
  updatedAt: '2026-10-01T08:00:00.000Z',
  ...changes,
});

export const teacher = (id: string, firstName: string, lastName: string) => ({
  id,
  title: 'Dr',
  firstName,
  lastName,
});

/** Réponse paginée du référentiel, en une page. */
export const directory = (data: unknown[]) => ({ data, pagination: { totalPages: 1 } });

export const pdfFile = (name = 'memoire.pdf', type = 'application/pdf') =>
  new File(['%PDF-1.7'], name, { type });
