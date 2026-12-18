import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ReferentielClient,
  type Person,
  type Room,
  type Student,
  type Teacher,
} from '../referentiel/referentiel.client.js';
import { FakeReferentiel } from './fake-referentiel.js';

/** Identifiants de toutes formes : seuls etu-/ens- (personnes), sal- (salles), etu- (fiche) se résolvent. */
const IDS = ['etu-0001', 'ens-0001', 'adm-0001', 'tst-0001', 'sal-c101', 'pro-2026-3cs-ia'];
/** Salles que P2 liste (GET /rooms) : uniquement des `sal-…`. */
const LISTED_ROOMS = ['sal-c101', 'sal-c102'];
/** Enseignants que P2 liste (GET /teachers) : uniquement des `ens-…`. */
const LISTED_TEACHERS = ['ens-0001', 'ens-0002'];

const person = (id: string): Person => ({ id, firstName: 'P', lastName: 'N', email: null });
const room = (id: string): Room => ({ id, label: `Salle ${id}`, capacity: 20 });
const student = (id: string): Student => ({
  ...person(id),
  registrationNumber: '2022-0001',
  cohortId: 'pro-2026-3cs-ia',
  groupId: null,
  level: '3CS',
  departmentId: 'dep-0002',
  academicYearId: 'au-2026-2027',
  status: 'enrolled',
});
const teacher = (id: string): Teacher => ({
  ...person(id),
  departmentId: 'dep-0002',
  domains: ['Réseaux'],
});

/** Faux P2 qui connaît TOUS les identifiants demandés : seul le routage du client décide des `null`. */
function omniscientP2() {
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  return vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const ids = url.searchParams.get('ids')?.split(',') ?? [];
    if (url.pathname.endsWith('/academic-years')) {
      return json({ data: [{ id: 'au-2026-2027', label: '2026-2027', status: 'current' }] });
    }
    const one = /\/students\/([^/]+)$/.exec(url.pathname)?.[1];
    if (one) return json({ ...student(one), institutionalEmail: null, sex: 'M' });
    const make = url.pathname.endsWith('/rooms')
      ? room
      : url.pathname.endsWith('/teachers')
        ? teacher
        : url.pathname.endsWith('/students')
          ? student
          : person;
    // Liste des étudiants (sans ids=) : ceux du jeu, filtrés par niveau, promotion et statut.
    if (url.pathname.endsWith('/students') && !url.searchParams.has('ids')) {
      const students = LISTED_STUDENTS.filter((s) =>
        ['level', 'cohortId', 'status'].every((key) => {
          const wanted = url.searchParams.get(key);
          return wanted === null || s[key as 'level' | 'cohortId' | 'status'] === wanted;
        }),
      ).map((s) => ({ ...s, institutionalEmail: null, sex: 'M' }));
      return json({
        data: students,
        pagination: { page: 1, pageSize: 100, totalItems: students.length, totalPages: 1 },
      });
    }
    // Liste des enseignants (sans ids=) : les enseignants du jeu, en une page.
    if (url.pathname.endsWith('/teachers') && !url.searchParams.has('ids')) {
      const teachers = LISTED_TEACHERS.map((id) => ({ ...teacher(id), institutionalEmail: null }));
      return json({
        data: teachers,
        pagination: { page: 1, pageSize: 100, totalItems: teachers.length, totalPages: 1 },
      });
    }
    // Liste des salles (sans ids=) : les salles du jeu, en une page.
    if (url.pathname.endsWith('/rooms') && !url.searchParams.has('ids')) {
      const rooms = LISTED_ROOMS.map(room);
      return json({
        data: rooms,
        pagination: { page: 1, pageSize: 100, totalItems: rooms.length, totalPages: 1 },
      });
    }
    return json({ data: ids.map((id) => ({ ...make(id), institutionalEmail: null })) });
  });
}

/** Étudiants que P2 liste (GET /students) : niveaux, promotions et statuts variés. */
const LISTED_STUDENTS: Student[] = [
  student('etu-0001'),
  { ...student('etu-0002'), level: '2CS', cohortId: 'pro-2026-2cs' },
  { ...student('etu-0003'), status: 'suspended' },
  { ...student('etu-0004'), cohortId: 'pro-2026-3cs-sil' },
];

const resolvedKeys = (map: Map<string, unknown>) =>
  [...map].filter(([, value]) => value !== null).map(([key]) => key);

describe('FakeReferentiel', () => {
  const fake = new FakeReferentiel({
    people: IDS.map(person),
    rooms: IDS.map(room),
    students: IDS.map(student),
    teachers: IDS.map(teacher),
  });

  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', omniscientP2());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('suit le routage par préfixe du vrai client : adm-, tst-… semés donnent null', async () => {
    expect(resolvedKeys(await fake.getPeople(IDS))).toEqual(['etu-0001', 'ens-0001']);
    expect(resolvedKeys(await fake.getRooms(IDS))).toEqual(['sal-c101']);
    expect(resolvedKeys(await fake.getTeachers(IDS))).toEqual(['ens-0001']);
    expect(await fake.getStudent('etu-0001')).not.toBeNull();
    expect(await fake.getStudent('ens-0001')).toBeNull();
    expect(await fake.getStudent('adm-0001')).toBeNull();
  });

  it('résout exactement les mêmes identifiants que ReferentielClient (P2 connaissant tout)', async () => {
    const real = new ReferentielClient();

    expect(resolvedKeys(await fake.getPeople(IDS))).toEqual(
      resolvedKeys(await real.getPeople(IDS)),
    );
    expect(resolvedKeys(await fake.getRooms(IDS))).toEqual(resolvedKeys(await real.getRooms(IDS)));
    expect(resolvedKeys(await fake.getTeachers(IDS))).toEqual(
      resolvedKeys(await real.getTeachers(IDS)),
    );
    expect((await fake.getTeachers(['ens-0001'])).get('ens-0001')).toEqual(
      (await real.getTeachers(['ens-0001'])).get('ens-0001'),
    );
    for (const id of IDS) {
      expect((await fake.getStudent(id)) !== null, id).toBe((await real.getStudent(id)) !== null);
    }
    expect(await fake.getStudents(IDS)).toEqual(await real.getStudents(IDS));
    expect(resolvedKeys(await fake.getStudents(IDS))).toEqual(['etu-0001']);
  });

  it('listRooms : mêmes salles que ReferentielClient (seules les sal- sont listées)', async () => {
    const listed = new FakeReferentiel({ rooms: [...IDS, ...LISTED_ROOMS].map(room) });
    const real = new ReferentielClient();

    expect(await listed.listRooms()).toEqual(await real.listRooms());
    expect((await listed.listRooms())?.map((r) => r.id)).toEqual(LISTED_ROOMS);
  });

  it('listRooms : filtres minCapacity et type (type déclaré sur la salle semée)', async () => {
    const listed = new FakeReferentiel({
      rooms: [
        { ...room('sal-a'), capacity: 10, type: 'classroom' },
        { ...room('sal-b'), capacity: 40, type: 'meeting_room' },
        { ...room('sal-c'), capacity: null },
      ],
    });

    expect((await listed.listRooms({ minCapacity: 20 }))?.map((r) => r.id)).toEqual(['sal-b']);
    expect((await listed.listRooms({ type: 'classroom' }))?.map((r) => r.id)).toEqual(['sal-a']);
    // Le type ne fait pas partie de la salle renvoyée, comme avec le vrai client.
    expect(await listed.listRooms({ type: 'meeting_room' })).toEqual([
      { id: 'sal-b', label: 'Salle sal-b', capacity: 40 },
    ]);
  });

  it('listStudents : mêmes étudiants que ReferentielClient, filtres niveau, promotion et statut', async () => {
    const listed = new FakeReferentiel({ students: LISTED_STUDENTS });
    const real = new ReferentielClient();

    for (const filter of [
      {},
      { level: '3CS' as const },
      { level: '3CS' as const, status: 'enrolled' as const },
      { cohortId: 'pro-2026-3cs-sil' },
    ]) {
      expect(await listed.listStudents(filter)).toEqual(await real.listStudents(filter));
    }
    expect(
      (await listed.listStudents({ level: '3CS', status: 'enrolled' }))?.map((s) => s.id),
    ).toEqual(['etu-0001', 'etu-0004']);
  });

  it('listTeachers : mêmes enseignants que ReferentielClient (seuls les ens- sont listés)', async () => {
    const listed = new FakeReferentiel({ teachers: [...IDS, ...LISTED_TEACHERS].map(teacher) });
    const real = new ReferentielClient();

    expect(await listed.listTeachers()).toEqual(await real.listTeachers());
    expect((await listed.listTeachers())?.map((t) => t.id)).toEqual(LISTED_TEACHERS);
  });

  it('findTeacher / findRoom : mêmes résultats que ReferentielClient ; injoignable → unreachable', async () => {
    const real = new ReferentielClient();
    // P2 connaît tout : seul le routage par préfixe décide de `unknown`.
    for (const id of IDS) {
      expect(await fake.findTeacher(id), id).toEqual(await real.findTeacher(id));
      expect(await fake.findRoom(id), id).toEqual(await real.findRoom(id));
    }
    expect((await fake.findTeacher('ens-0001')).status).toBe('found');
    expect((await fake.findRoom('sal-c101')).status).toBe('found');
    expect(await new FakeReferentiel().findTeacher('ens-0404')).toEqual({ status: 'unknown' });

    const down = new FakeReferentiel({
      teachers: [teacher('ens-0001')],
      rooms: [room('sal-c101')],
    });
    down.unavailable = true;
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    expect(await down.findTeacher('ens-0001')).toEqual({ status: 'unreachable' });
    expect(await down.findRoom('sal-c101')).toEqual({ status: 'unreachable' });
    expect(await real.findTeacher('ens-0001')).toEqual({ status: 'unreachable' });
    expect(await real.findRoom('sal-c101')).toEqual({ status: 'unreachable' });
  });

  it('findStudent et findCurrentAcademicYear : mêmes résultats que le vrai client (R46)', async () => {
    const real = new ReferentielClient();
    for (const id of IDS) {
      expect(await fake.findStudent(id), id).toEqual(await real.findStudent(id));
    }
    expect((await fake.findStudent('etu-0001')).status).toBe('found');
    expect(await new FakeReferentiel().findStudent('etu-0404')).toEqual({ status: 'unknown' });
    expect(await fake.findCurrentAcademicYear()).toEqual(await real.findCurrentAcademicYear());

    const none = new FakeReferentiel();
    none.currentAcademicYearId = null;
    expect(await none.findCurrentAcademicYear()).toEqual({ status: 'unknown' });

    const down = new FakeReferentiel({ students: [student('etu-0001')] });
    down.unavailable = true;
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    expect(await down.findStudent('etu-0001')).toEqual({ status: 'unreachable' });
    expect(await down.findCurrentAcademicYear()).toEqual({ status: 'unreachable' });
    expect(await real.findStudent('etu-0001')).toEqual({ status: 'unreachable' });
    expect(await real.findCurrentAcademicYear()).toEqual({ status: 'unreachable' });
  });

  it('unavailable simule P2 injoignable : tout est null, comme le vrai client en échec', async () => {
    const down = new FakeReferentiel({ people: [person('etu-0001')], rooms: [room('sal-c101')] });
    down.unavailable = true;

    expect(resolvedKeys(await down.getPeople(['etu-0001']))).toEqual([]);
    expect(resolvedKeys(await down.getRooms(['sal-c101']))).toEqual([]);
    expect(await down.listRooms()).toBeNull();
    expect(await down.listStudents()).toBeNull();
    expect(await down.listTeachers()).toBeNull();

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    expect(await new ReferentielClient().listRooms()).toBeNull();
  });
});
