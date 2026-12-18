import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { runWithCallerToken } from './caller-token.js';
import { ReferentielClient } from './referentiel.client.js';

/**
 * Client du référentiel (P2) : `fetch` est remplacé par un faux serveur qui répond selon le
 * contrat platform/core-data/contracts/referentiel.openapi.yaml (`{ data, pagination }`).
 */

const P2 = 'http://p2.test';

const student = (id: string) => ({
  id,
  registrationNumber: '2022-0001',
  lastName: `Nom-${id}`,
  firstName: `Prénom-${id}`,
  sex: 'M',
  institutionalEmail: `${id}@etu.estin.test`,
  cohortId: 'pro-2026-3cs-ia',
  groupId: 'grp-2026-3cs-ia-g1',
  level: '3CS',
  departmentId: 'dep-0002',
  academicYearId: 'au-2026-2027',
  entryYear: 2022,
  status: 'enrolled',
});

const teacher = (id: string) => ({
  id,
  staffNumber: 'ENS-0009',
  title: 'Pr',
  lastName: `Nom-${id}`,
  firstName: `Prénom-${id}`,
  sex: 'F',
  institutionalEmail: `${id}@estin.test`,
  departmentId: 'dep-0002',
  grade: 'PR',
  employmentStatus: 'permanent',
  domains: ['Apprentissage automatique'],
  active: true,
});

const room = (id: string) => ({
  id,
  code: 'C101',
  label: 'Salle de TP C101',
  building: 'Bloc C',
  floor: 1,
  type: 'computer_lab',
  capacity: 24,
  examCapacity: 12,
  equipment: ['projector'],
  accessible: true,
  active: true,
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const page = (data: unknown[]) =>
  json({ data, pagination: { page: 1, pageSize: 100, totalItems: data.length, totalPages: 1 } });

/** Faux P2 : renvoie les fiches demandées dont l'identifiant est « connu ». */
function fakeP2(known: (id: string) => boolean = () => true) {
  return vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const ids = url.searchParams.get('ids')?.split(',') ?? [];
    const found = ids.filter(known);
    if (url.pathname.endsWith('/core-data/students')) return page(found.map(student));
    if (url.pathname.endsWith('/core-data/teachers')) return page(found.map(teacher));
    if (url.pathname.endsWith('/core-data/rooms')) return page(found.map(room));
    const one = /\/core-data\/students\/([^/]+)$/.exec(url.pathname)?.[1];
    if (one) {
      return known(one)
        ? json(student(one))
        : json({ code: 'RESOURCE_NOT_FOUND', message: 'Introuvable.' }, 404);
    }
    return json({ code: 'ROUTE_NOT_FOUND', message: '?' }, 404);
  });
}

const calls = (fetchMock: Mock) =>
  fetchMock.mock.calls.map(([input, init]) => ({
    url: new URL(String(input)),
    headers: new Headers((init as RequestInit | undefined)?.headers),
  }));

const range = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${prefix}-${String(i + 1).padStart(4, '0')}`);

describe('ReferentielClient', () => {
  let fetchMock: Mock;
  let warn: Mock;
  let client: ReferentielClient;

  beforeEach(() => {
    vi.stubEnv('CORE_DATA_URL', P2);
    fetchMock = fakeP2();
    vi.stubGlobal('fetch', fetchMock);
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined) as Mock;
    client = new ReferentielClient();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('résout 250 identifiants en 3 appels de 100 au plus', async () => {
    const ids = range('etu', 250);

    const people = await client.getPeople(ids);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const { url } of calls(fetchMock)) {
      expect(url.origin + url.pathname).toBe(`${P2}/api/v1/core-data/students`);
      const batch = url.searchParams.get('ids')?.split(',') ?? [];
      expect(batch.length).toBeGreaterThan(0);
      expect(batch.length).toBeLessThanOrEqual(100);
      // Une page doit pouvoir contenir tout le lot (20 par défaut côté P2).
      expect(Number(url.searchParams.get('pageSize'))).toBeGreaterThanOrEqual(batch.length);
    }
    expect(people.size).toBe(250);
    expect([...people.values()].every((person) => person !== null)).toBe(true);
  });

  it('un identifiant inconnu de P2 donne null', async () => {
    vi.stubGlobal('fetch', (fetchMock = fakeP2((id) => id !== 'etu-9999')));

    const people = await client.getPeople(['etu-0001', 'etu-9999']);

    expect(people.get('etu-9999')).toBeNull();
    expect(people.get('etu-0001')).toEqual({
      id: 'etu-0001',
      firstName: 'Prénom-etu-0001',
      lastName: 'Nom-etu-0001',
      email: 'etu-0001@etu.estin.test',
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('P2 injoignable : renvoie null pour tous, sans lever', async () => {
    vi.stubGlobal('fetch', (fetchMock = vi.fn().mockRejectedValue(new TypeError('fetch failed'))));
    const ids = [...range('etu', 150), 'ens-0001', 'ens-0002'];

    const people = await client.getPeople(ids);

    expect(people.size).toBe(152);
    expect([...people.values()].every((person) => person === null)).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('P2 en erreur (5xx) : renvoie null pour tous, un seul avertissement', async () => {
    vi.stubGlobal(
      'fetch',
      (fetchMock = vi.fn(async () => json({ code: 'INTERNAL_ERROR', message: 'x' }, 503))),
    );

    const people = await client.getPeople([...range('etu', 120), 'ens-0009']);
    const rooms = await client.getRooms(['sal-c101']);
    const one = await client.getStudent('etu-0083');

    expect([...people.values()].every((person) => person === null)).toBe(true);
    expect(rooms.get('sal-c101')).toBeNull();
    expect(one).toBeNull();
    expect(warn).toHaveBeenCalledTimes(3); // un par appel du client, pas un par lot
  });

  it("transmet le jeton de l'appelant", async () => {
    await runWithCallerToken('abc', () => client.getPeople(['etu-0001', 'ens-0001']));
    await runWithCallerToken('abc', () => client.getRooms(['sal-c101']));
    await runWithCallerToken('abc', () => client.getStudent('etu-0001'));
    await runWithCallerToken('abc', () => client.listRooms());

    expect(fetchMock).toHaveBeenCalledTimes(5);
    for (const { headers } of calls(fetchMock)) {
      expect(headers.get('authorization')).toBe('Bearer abc');
    }
  });

  it('aiguille etu- vers les étudiants et ens- vers les enseignants ; adm- et inconnus : null sans appel', async () => {
    const people = await client.getPeople(['etu-0083', 'ens-0009', 'adm-0001', 'tst-0001', '']);

    const paths = calls(fetchMock).map(({ url }) => url.pathname);
    expect(paths.sort()).toEqual(['/api/v1/core-data/students', '/api/v1/core-data/teachers']);
    expect(people.get('etu-0083')).toEqual({
      id: 'etu-0083',
      firstName: 'Prénom-etu-0083',
      lastName: 'Nom-etu-0083',
      email: 'etu-0083@etu.estin.test',
    });
    expect(people.get('ens-0009')).toEqual({
      id: 'ens-0009',
      firstName: 'Prénom-ens-0009',
      lastName: 'Nom-ens-0009',
      email: 'ens-0009@estin.test',
    });
    expect(people.get('adm-0001')).toBeNull();
    expect(people.get('tst-0001')).toBeNull();
    expect(people.has('')).toBe(false);
  });

  it('dédoublonne les identifiants et ne fait aucun appel pour une liste vide', async () => {
    expect((await client.getPeople([])).size).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();

    const people = await client.getPeople(['etu-0001', 'etu-0001']);
    expect(people.size).toBe(1);
    expect(calls(fetchMock)[0]?.url.searchParams.get('ids')).toBe('etu-0001');
  });

  it('getRooms : libellé et capacité, salle inconnue → null', async () => {
    vi.stubGlobal('fetch', (fetchMock = fakeP2((id) => id === 'sal-c101')));

    const rooms = await client.getRooms(['sal-c101', 'sal-x999']);

    expect(calls(fetchMock).map(({ url }) => url.pathname)).toEqual(['/api/v1/core-data/rooms']);
    expect(rooms.get('sal-c101')).toEqual({
      id: 'sal-c101',
      label: 'Salle de TP C101',
      capacity: 24,
    });
    expect(rooms.get('sal-x999')).toBeNull();
  });

  it('getTeachers : département et domaines ; inconnu → null ; etu-/adm- → null sans appel', async () => {
    vi.stubGlobal('fetch', (fetchMock = fakeP2((id) => id === 'ens-0009')));

    const teachers = await client.getTeachers(['ens-0009', 'ens-9999', 'etu-0083', 'adm-0001']);

    expect(calls(fetchMock).map(({ url }) => url.pathname)).toEqual(['/api/v1/core-data/teachers']);
    expect(teachers.get('ens-0009')).toEqual({
      id: 'ens-0009',
      firstName: 'Prénom-ens-0009',
      lastName: 'Nom-ens-0009',
      email: 'ens-0009@estin.test',
      departmentId: 'dep-0002',
      domains: ['Apprentissage automatique'],
    });
    expect(teachers.get('ens-9999')).toBeNull();
    expect(teachers.get('etu-0083')).toBeNull();
    expect(teachers.get('adm-0001')).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it('getStudent : fiche complète ; inconnu (404) → null sans avertissement', async () => {
    vi.stubGlobal('fetch', (fetchMock = fakeP2((id) => id === 'etu-0083')));

    expect(await client.getStudent('etu-0083')).toEqual({
      id: 'etu-0083',
      firstName: 'Prénom-etu-0083',
      lastName: 'Nom-etu-0083',
      email: 'etu-0083@etu.estin.test',
      registrationNumber: '2022-0001',
      cohortId: 'pro-2026-3cs-ia',
      groupId: 'grp-2026-3cs-ia-g1',
      level: '3CS',
      departmentId: 'dep-0002',
      academicYearId: 'au-2026-2027',
      status: 'enrolled',
    });
    expect(calls(fetchMock)[0]?.url.pathname).toBe('/api/v1/core-data/students/etu-0083');
    expect(await client.getStudent('etu-0404')).toBeNull();
    expect(await client.getStudent('ens-0001')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(warn).not.toHaveBeenCalled();
  });

  it('getStudents : fiches complètes par lots de 100 ; inconnu → null ; ens-/adm- → null sans appel', async () => {
    vi.stubGlobal('fetch', (fetchMock = fakeP2((id) => id !== 'etu-0404')));
    const ids = [...range('etu', 150), 'etu-0404', 'ens-0001', 'adm-0001'];

    const students = await client.getStudents(ids);

    expect(students.get('etu-0083')).toEqual({
      id: 'etu-0083',
      firstName: 'Prénom-etu-0083',
      lastName: 'Nom-etu-0083',
      email: 'etu-0083@etu.estin.test',
      registrationNumber: '2022-0001',
      cohortId: 'pro-2026-3cs-ia',
      groupId: 'grp-2026-3cs-ia-g1',
      level: '3CS',
      departmentId: 'dep-0002',
      academicYearId: 'au-2026-2027',
      status: 'enrolled',
    });
    expect(students.get('etu-0404')).toBeNull();
    expect(students.get('ens-0001')).toBeNull();
    expect(students.get('adm-0001')).toBeNull();
    const urls = calls(fetchMock).map((call) => call.url);
    expect(urls.map((url) => url.pathname)).toEqual([
      '/api/v1/core-data/students',
      '/api/v1/core-data/students',
    ]);
    expect(urls.map((url) => url.searchParams.get('ids')?.split(',').length)).toEqual([100, 51]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('getStudents : P2 en erreur → null pour tous, un seul avertissement, sans lever', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ code: 'AUTH_FORBIDDEN', message: '?' }, 403)),
    );

    const students = await client.getStudents(['etu-0001', 'etu-0083']);

    expect([...students.values()]).toEqual([null, null]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('identifiant mal formé (URIError à l’encodage) : null, sans lever', async () => {
    const malformed = 'etu-\uD800'; // demi-paire de substitution seule : encodeURIComponent lève

    const people = await client.getPeople([malformed, 'ens-0001']);
    const one = await client.getStudent(malformed);

    expect(people.get(malformed)).toBeNull();
    expect(people.get('ens-0001')).not.toBeNull();
    expect(one).toBeNull();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  describe('findStudent (R46 : fiche lue avec le jeton de l’étudiant, trouvée, inconnue ou P2 injoignable)', () => {
    it('trouvée : la fiche avec son année universitaire ; inconnue (404) : unknown, sans avertissement', async () => {
      vi.stubGlobal('fetch', (fetchMock = fakeP2((id) => id === 'etu-0083')));

      expect(await client.findStudent('etu-0083')).toEqual({
        status: 'found',
        value: expect.objectContaining({
          id: 'etu-0083',
          level: '3CS',
          academicYearId: 'au-2026-2027',
          status: 'enrolled',
        }),
      });
      expect(await client.findStudent('etu-0404')).toEqual({ status: 'unknown' });
      expect(calls(fetchMock).map(({ url }) => url.pathname)).toEqual([
        '/api/v1/core-data/students/etu-0083',
        '/api/v1/core-data/students/etu-0404',
      ]);
      expect(warn).not.toHaveBeenCalled();
    });

    it('autre préfixe : unknown, sans appel', async () => {
      expect(await client.findStudent('ens-0001')).toEqual({ status: 'unknown' });
      expect(await client.findStudent('adm-0001')).toEqual({ status: 'unknown' });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('P2 en erreur, refus ou injoignable : unreachable, un avertissement par appel, sans lever', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => json({ code: 'INTERNAL_ERROR', message: 'x' }, 500)),
      );
      expect(await client.findStudent('etu-0083')).toEqual({ status: 'unreachable' });

      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
      expect(await client.findStudent('etu-0083')).toEqual({ status: 'unreachable' });
      expect(await client.getStudent('etu-0083')).toBeNull();

      expect(warn).toHaveBeenCalledTimes(3);
    });
  });

  describe('findCurrentAcademicYear (année universitaire en cours)', () => {
    const years = (data: unknown[]) => vi.fn(async () => json({ data }));

    it('lit `GET /academic-years?status=current` avec le jeton de l’appelant', async () => {
      const fetchYears = years([{ id: 'au-2026-2027', label: '2026-2027', status: 'current' }]);
      vi.stubGlobal('fetch', fetchYears);

      expect(
        await runWithCallerToken('jeton-etudiant', () => client.findCurrentAcademicYear()),
      ).toEqual({ status: 'found', value: 'au-2026-2027' });
      const [call] = calls(fetchYears);
      expect(call?.url.pathname).toBe('/api/v1/core-data/academic-years');
      expect(call?.url.searchParams.get('status')).toBe('current');
      expect(call?.headers.get('authorization')).toBe('Bearer jeton-etudiant');
      expect(warn).not.toHaveBeenCalled();
    });

    it('aucune année en cours (ou réponse sans année « current ») : unknown', async () => {
      vi.stubGlobal('fetch', years([]));
      expect(await client.findCurrentAcademicYear()).toEqual({ status: 'unknown' });
      vi.stubGlobal('fetch', years([{ id: 'au-2025-2026', status: 'closed' }]));
      expect(await client.findCurrentAcademicYear()).toEqual({ status: 'unknown' });
      expect(warn).not.toHaveBeenCalled();
    });

    it('P2 en erreur, injoignable ou réponse inattendue : unreachable, un avertissement, sans lever', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => json({ code: 'INTERNAL_ERROR', message: 'x' }, 503)),
      );
      expect(await client.findCurrentAcademicYear()).toEqual({ status: 'unreachable' });
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
      expect(await client.findCurrentAcademicYear()).toEqual({ status: 'unreachable' });
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => json({ items: [] })),
      );
      expect(await client.findCurrentAcademicYear()).toEqual({ status: 'unreachable' });
      expect(warn).toHaveBeenCalledTimes(3);
    });
  });

  describe('findTeacher et findRoom (un identifiant : trouvé, inconnu ou P2 injoignable)', () => {
    it('trouvé : la fiche ; inconnu de P2 : unknown, sans avertissement', async () => {
      vi.stubGlobal('fetch', (fetchMock = fakeP2((id) => !id.endsWith('404'))));

      expect(await client.findTeacher('ens-0001')).toEqual({
        status: 'found',
        value: {
          id: 'ens-0001',
          firstName: 'Prénom-ens-0001',
          lastName: 'Nom-ens-0001',
          email: 'ens-0001@estin.test',
          departmentId: 'dep-0002',
          domains: ['Apprentissage automatique'],
        },
      });
      expect(await client.findTeacher('ens-0404')).toEqual({ status: 'unknown' });
      expect(await client.findRoom('sal-c101')).toEqual({
        status: 'found',
        value: { id: 'sal-c101', label: 'Salle de TP C101', capacity: 24 },
      });
      expect(await client.findRoom('sal-x404')).toEqual({ status: 'unknown' });
      expect(calls(fetchMock).map(({ url }) => url.pathname)).toEqual([
        '/api/v1/core-data/teachers',
        '/api/v1/core-data/teachers',
        '/api/v1/core-data/rooms',
        '/api/v1/core-data/rooms',
      ]);
      expect(warn).not.toHaveBeenCalled();
    });

    it('autre préfixe : unknown, sans appel', async () => {
      expect(await client.findTeacher('etu-0001')).toEqual({ status: 'unknown' });
      expect(await client.findTeacher('adm-0001')).toEqual({ status: 'unknown' });
      expect(await client.findRoom('ens-0001')).toEqual({ status: 'unknown' });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('P2 en erreur ou injoignable : unreachable, un avertissement par appel, sans lever', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => json({ code: 'INTERNAL_ERROR', message: 'x' }, 503)),
      );
      expect(await client.findTeacher('ens-0001')).toEqual({ status: 'unreachable' });

      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
      expect(await client.findRoom('sal-c101')).toEqual({ status: 'unreachable' });

      expect(warn).toHaveBeenCalledTimes(2);
    });
  });

  describe('listRooms', () => {
    /** Faux P2 paginé : `total` salles en service, servies par pages selon page/pageSize. */
    function roomsP2(total: number, failOnPage?: number) {
      const all = range('sal-t', total).map((id) => room(id.toLowerCase()));
      return vi.fn(async (input: string | URL | Request) => {
        const url = new URL(String(input));
        const pageNumber = Number(url.searchParams.get('page') ?? '1');
        const pageSize = Number(url.searchParams.get('pageSize') ?? '20');
        if (pageNumber === failOnPage) return json({ code: 'INTERNAL_ERROR', message: 'x' }, 503);
        const data = all.slice((pageNumber - 1) * pageSize, pageNumber * pageSize);
        return json({
          data,
          pagination: {
            page: pageNumber,
            pageSize,
            totalItems: total,
            totalPages: Math.ceil(total / pageSize),
          },
        });
      });
    }

    it('suit la pagination : 230 salles → 3 appels de 100, salles en service seulement', async () => {
      vi.stubGlobal('fetch', (fetchMock = roomsP2(230)));

      const rooms = await client.listRooms();

      expect(fetchMock).toHaveBeenCalledTimes(3);
      const urls = calls(fetchMock).map(({ url }) => url);
      expect(urls.map((url) => url.origin + url.pathname)).toEqual(
        Array(3).fill(`${P2}/api/v1/core-data/rooms`),
      );
      expect(urls.map((url) => url.searchParams.get('page'))).toEqual(['1', '2', '3']);
      for (const url of urls) {
        expect(url.searchParams.get('pageSize')).toBe('100');
        expect(url.searchParams.get('active')).toBe('true');
      }
      expect(rooms).toHaveLength(230);
      expect(rooms?.[0]).toEqual({ id: 'sal-t-0001', label: 'Salle de TP C101', capacity: 24 });
      expect(new Set(rooms?.map((r) => r.id)).size).toBe(230);
      expect(warn).not.toHaveBeenCalled();
    });

    it('transmet les filtres type et minCapacity', async () => {
      vi.stubGlobal('fetch', (fetchMock = roomsP2(3)));

      await client.listRooms({ type: 'meeting_room', minCapacity: 20 });

      const url = calls(fetchMock)[0]?.url;
      expect(url?.searchParams.get('type')).toBe('meeting_room');
      expect(url?.searchParams.get('minCapacity')).toBe('20');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('aucune salle : une liste vide (pas null), un seul appel', async () => {
      vi.stubGlobal('fetch', (fetchMock = roomsP2(0)));

      expect(await client.listRooms()).toEqual([]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('P2 en erreur sur une page : null, un seul avertissement, sans lever', async () => {
      vi.stubGlobal('fetch', (fetchMock = roomsP2(230, 2)));

      expect(await client.listRooms()).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('P2 injoignable ou réponse inattendue : null, un avertissement par appel', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
      expect(await client.listRooms()).toBeNull();

      vi.stubGlobal(
        'fetch',
        vi.fn(async () => json({ unexpected: true })),
      );
      expect(await client.listRooms()).toBeNull();

      expect(warn).toHaveBeenCalledTimes(2);
    });
  });

  describe('listStudents', () => {
    /** Faux P2 paginé : `total` étudiants, servis par pages selon page/pageSize. */
    function studentsP2(total: number, failOnPage?: number) {
      const all = range('etu-9', total).map(student);
      return vi.fn(async (input: string | URL | Request) => {
        const url = new URL(String(input));
        const pageNumber = Number(url.searchParams.get('page') ?? '1');
        const pageSize = Number(url.searchParams.get('pageSize') ?? '20');
        if (pageNumber === failOnPage) return json({ code: 'AUTH_FORBIDDEN', message: 'x' }, 403);
        return json({
          data: all.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
          pagination: {
            page: pageNumber,
            pageSize,
            totalItems: total,
            totalPages: Math.ceil(total / pageSize),
          },
        });
      });
    }

    it('suit la pagination (150 étudiants → 2 appels de 100) et transmet les filtres', async () => {
      vi.stubGlobal('fetch', (fetchMock = studentsP2(150)));

      const students = await client.listStudents({
        level: '3CS',
        cohortId: 'pro-2026-3cs-ia',
        status: 'enrolled',
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      const urls = calls(fetchMock).map(({ url }) => url);
      expect(urls.map((url) => url.origin + url.pathname)).toEqual(
        Array(2).fill(`${P2}/api/v1/core-data/students`),
      );
      expect(urls.map((url) => url.searchParams.get('page'))).toEqual(['1', '2']);
      for (const url of urls) {
        expect(url.searchParams.get('pageSize')).toBe('100');
        expect(url.searchParams.get('level')).toBe('3CS');
        expect(url.searchParams.get('cohortId')).toBe('pro-2026-3cs-ia');
        expect(url.searchParams.get('status')).toBe('enrolled');
        expect(url.searchParams.has('active')).toBe(false);
      }
      expect(students).toHaveLength(150);
      expect(students?.[0]).toEqual({
        id: 'etu-9-0001',
        firstName: 'Prénom-etu-9-0001',
        lastName: 'Nom-etu-9-0001',
        email: 'etu-9-0001@etu.estin.test',
        registrationNumber: '2022-0001',
        cohortId: 'pro-2026-3cs-ia',
        groupId: 'grp-2026-3cs-ia-g1',
        level: '3CS',
        departmentId: 'dep-0002',
        academicYearId: 'au-2026-2027',
        status: 'enrolled',
      });
      expect(warn).not.toHaveBeenCalled();
    });

    it('sans filtre : aucun paramètre de filtre ; aucun étudiant : une liste vide', async () => {
      vi.stubGlobal('fetch', (fetchMock = studentsP2(0)));

      expect(await client.listStudents()).toEqual([]);
      const url = calls(fetchMock)[0]?.url;
      expect([...(url?.searchParams.keys() ?? [])].sort()).toEqual(['page', 'pageSize']);
    });

    it('P2 refuse (jeton étudiant : 403) ou ne répond pas : null, un avertissement, sans lever', async () => {
      vi.stubGlobal('fetch', (fetchMock = studentsP2(150, 2)));
      expect(await client.listStudents({ level: '3CS' })).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toContain('liste des étudiants non lue');

      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
      expect(await client.listStudents()).toBeNull();
      expect(warn).toHaveBeenCalledTimes(2);
    });
  });

  describe('listTeachers', () => {
    /** Faux P2 paginé : `total` enseignants actifs, servis par pages selon page/pageSize. */
    function teachersP2(total: number, failOnPage?: number) {
      const all = range('ens-9', total).map(teacher);
      return vi.fn(async (input: string | URL | Request) => {
        const url = new URL(String(input));
        const pageNumber = Number(url.searchParams.get('page') ?? '1');
        const pageSize = Number(url.searchParams.get('pageSize') ?? '20');
        if (pageNumber === failOnPage) return json({ code: 'INTERNAL_ERROR', message: 'x' }, 503);
        return json({
          data: all.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
          pagination: {
            page: pageNumber,
            pageSize,
            totalItems: total,
            totalPages: Math.ceil(total / pageSize),
          },
        });
      });
    }

    it('suit la pagination (120 enseignants → 2 appels de 100), enseignants actifs seulement', async () => {
      vi.stubGlobal('fetch', (fetchMock = teachersP2(120)));

      const teachers = await client.listTeachers();

      expect(fetchMock).toHaveBeenCalledTimes(2);
      const urls = calls(fetchMock).map(({ url }) => url);
      expect(urls.map((url) => url.origin + url.pathname)).toEqual(
        Array(2).fill(`${P2}/api/v1/core-data/teachers`),
      );
      expect(urls.map((url) => url.searchParams.get('page'))).toEqual(['1', '2']);
      for (const url of urls) {
        expect(url.searchParams.get('pageSize')).toBe('100');
        expect(url.searchParams.get('active')).toBe('true');
      }
      expect(teachers).toHaveLength(120);
      expect(teachers?.[0]).toEqual({
        id: 'ens-9-0001',
        firstName: 'Prénom-ens-9-0001',
        lastName: 'Nom-ens-9-0001',
        email: 'ens-9-0001@estin.test',
        departmentId: 'dep-0002',
        domains: ['Apprentissage automatique'],
      });
      expect(warn).not.toHaveBeenCalled();
    });

    it('aucun enseignant : une liste vide ; P2 en erreur ou injoignable : null, un avertissement', async () => {
      vi.stubGlobal('fetch', (fetchMock = teachersP2(0)));
      expect(await client.listTeachers()).toEqual([]);

      vi.stubGlobal('fetch', (fetchMock = teachersP2(120, 2)));
      expect(await client.listTeachers()).toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toContain('liste des enseignants non lue');

      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
      expect(await client.listTeachers()).toBeNull();
      expect(warn).toHaveBeenCalledTimes(2);
    });
  });

  it('sans CORE_DATA_URL, vise la maquette Prism (http://localhost:4010)', async () => {
    vi.stubEnv('CORE_DATA_URL', undefined);

    await new ReferentielClient().getPeople(['etu-0001']);

    expect(calls(fetchMock)[0]?.url.origin).toBe('http://localhost:4010');
  });
});
