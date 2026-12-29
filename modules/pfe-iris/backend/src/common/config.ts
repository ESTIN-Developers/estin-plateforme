import { join } from 'node:path';

export interface PfeIrisConfig {
  coreDataUrl: string;
  storageDir: string;
  maxFileBytes: number;
  maxSubjectsPerTeacher: number;
  maxApplicationsPerStudent: number;
  studentLevel: string;
  supervisorBlocking: boolean;
}

function readInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Configuration invalide pour ${name} : entier positif attendu.`);
  }
  return value;
}

export function loadConfig(): PfeIrisConfig {
  const maxFileMb = readInt('PFE_IRIS_MAX_FILE_MB', 10);
  return {
    coreDataUrl: (process.env['CORE_DATA_URL'] ?? 'http://localhost:4011').replace(/\/+$/, ''),
    storageDir: process.env['PFE_IRIS_STORAGE_DIR'] ?? join(process.cwd(), 'storage'),
    maxFileBytes: maxFileMb * 1024 * 1024,
    maxSubjectsPerTeacher: readInt('PFE_IRIS_MAX_SUBJECTS', 3),
    maxApplicationsPerStudent: readInt('PFE_IRIS_MAX_APPLICATIONS', 3),
    studentLevel: process.env['PFE_IRIS_STUDENT_LEVEL'] ?? '3CS',
    supervisorBlocking: (process.env['PFE_IRIS_SUPERVISOR_BLOCKING'] ?? 'true') !== 'false',
  };
}
