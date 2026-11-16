// Tests d'intégration de la maquette « données » : chaque réponse est validée contre le contrat publié.
import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { packageRoot, runScript, schemaErrors } from './helpers.js';

let server: ChildProcess;
let base = '';

beforeAll(async () => {
  server = spawn(process.execPath, [join(packageRoot, 'mock', 'server.mjs'), '--port', '0'], {
    env: { ...process.env, CORE_DATA_MOCK_QUIET: '1' },
  });
  base = await new Promise<string>((resolve, reject) => {
    server.stdout?.on('data', (chunk: Buffer) => {
      const match = /(http:\/\/localhost:\d+\/api\/v1\/core-data)/.exec(chunk.toString());
      if (match?.[1]) resolve(match[1]);
    });
    server.on('exit', (code) => reject(new Error(`maquette arrêtée (code ${code})`)));
  });
});
afterAll(() => {
  server.kill();
});

const tokenFor = (personId: string, ...roles: string[]): string =>
  runScript('mock/token.mjs', personId, ...roles).trim();

async function get(path: string, token: string | null = 'dev') {
  const res = await fetch(base + path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

describe('maquette du référentiel', () => {
  it.each([
    ['/students?level=3CS&departmentId=dep-0002', 'StudentPage'],
    ['/students?groupId=grp-2026-1cp-g1&pageSize=100', 'StudentPage'],
    ['/teachers?departmentId=dep-0003&employmentStatus=permanent', 'TeacherPage'],
    ['/cohorts', 'CohortPage'],
    ['/rooms?type=computer_lab&minCapacity=20', 'RoomPage'],
    ['/students/etu-0083', 'Student'],
    ['/departments/dep-0002', 'Department'],
    ['/academic-years/au-2026-2027', 'AcademicYear'],
  ])('GET %s répond selon le schéma %s', async (path, schema) => {
    const { status, body } = await get(path);
    expect(status).toBe(200);
    expect(schemaErrors(schema, body)).toEqual([]);
  });

  it('filtre, pagine et résout les identifiants groupés', async () => {
    const { body } = await get('/students?level=3CS&departmentId=dep-0002&pageSize=3');
    const data = body.data as { level: string; departmentId: string }[];
    expect(data).toHaveLength(3);
    expect(data.every((s) => s.level === '3CS' && s.departmentId === 'dep-0002')).toBe(true);
    expect(body.pagination).toMatchObject({ page: 1, pageSize: 3, totalItems: 8, totalPages: 3 });

    const batch = await get('/students?ids=etu-0001,etu-0105,etu-9999');
    expect((batch.body.data as { id: string }[]).map((s) => s.id).sort()).toEqual([
      'etu-0001',
      'etu-0105',
    ]);
  });

  it.each([
    ['/students', null, 401, 'AUTH_TOKEN_MISSING'],
    ['/students?pageSize=500', 'dev', 422, 'VALIDATION_FAILED'],
    ['/students/abc', 'dev', 422, 'VALIDATION_FAILED'],
    ['/students/etu-9999', 'dev', 404, 'RESOURCE_NOT_FOUND'],
    ['/inconnu', 'dev', 404, 'ROUTE_NOT_FOUND'],
  ])('GET %s (jeton %s) → %i %s au format commun', async (path, token, status, code) => {
    const res = await get(path, token);
    expect(res.status).toBe(status);
    expect(res.body.code).toBe(code);
    expect(schemaErrors('Error', res.body)).toEqual([]);
  });
});

describe('règles d’accès (claims de P1)', () => {
  it('un étudiant lit sa fiche complète, pas celle d’un autre, ni la liste', async () => {
    const token = tokenFor('etu-0083');
    const own = await get('/students/etu-0083', token);
    expect(own.status).toBe(200);
    expect(own.body.birthDate).toBeDefined();
    expect((await get('/students/etu-0084', token)).body.code).toBe('AUTH_FORBIDDEN');
    expect((await get('/students', token)).status).toBe(403);
  });

  it('un enseignant ou un chef de département lit les fiches sans date ni lieu de naissance', async () => {
    for (const token of [tokenFor('ens-0010'), tokenFor('ens-0009')]) {
      const { status, body } = await get('/students/etu-0084', token);
      expect(status).toBe(200);
      expect(body).not.toHaveProperty('birthDate');
      expect(body).not.toHaveProperty('birthPlace');
      expect(body.registrationNumber).toBeDefined();
    }
  });

  it('l’administration lit tous les champs', async () => {
    const { body } = await get('/students/etu-0084', tokenFor('adm-0001'));
    expect(body.birthDate).toBeDefined();
    expect(body.birthPlace).toBeDefined();
  });

  it('un compte sans rôle n’a accès à rien (fermé par défaut)', async () => {
    const res = await get('/rooms', tokenFor('tst-0001'));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('AUTH_FORBIDDEN');
  });

  it('le jeton fabriqué par mock/token.mjs porte les claims de P1', () => {
    const payload = JSON.parse(
      Buffer.from(tokenFor('ens-0009').split('.')[1] ?? '', 'base64url').toString(),
    ) as Record<string, unknown>;
    expect(payload).toMatchObject({
      person_id: 'ens-0009',
      roles: ['teacher', 'department-head'],
      department_id: 'dep-0002',
      preferred_username: 'ens-0009',
      typ: 'Bearer',
    });
  });
});
