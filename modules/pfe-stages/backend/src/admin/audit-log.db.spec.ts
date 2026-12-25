import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN, createTestApp, resetTestApp, type TestApp } from '../testing/test-app.js';

let test: TestApp;
beforeAll(async () => {
  test = await createTestApp();
});
afterAll(() => test.app.close());
beforeEach(() => resetTestApp(test));

const SUBJECT = '11111111-0000-4000-8000-000000000000';
const ACTOR = 'adm-0001';

interface Entry {
  id: number;
  /** Heure du 10 mars 2027, à la microseconde au besoin. */
  at: string;
  action?: string;
  actorId?: string;
  entityType?: string;
  entityId?: string;
  details?: Record<string, string>;
}

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** En SQL : Prisma ne sait pas écrire les microsecondes que la base garde. */
async function record(...entries: Entry[]) {
  for (const entry of entries) {
    const at = `2027-03-10T${entry.at}Z`;
    await test.prisma.$executeRaw`
      INSERT INTO pfe_stages.audit_events
        (id, actor_id, action, entity_type, entity_id, details, created_at)
      VALUES (${uuid(entry.id)}::uuid, ${entry.actorId ?? ACTOR},
        ${entry.action ?? 'assignment_created'}, ${entry.entityType ?? 'assignment'},
        ${entry.entityId ?? uuid(entry.id)}::uuid, ${JSON.stringify(entry.details ?? {})}::jsonb,
        ${at}::timestamptz)`;
  }
}

const page = (query: string) => test.call(ADMIN, 'get', `/audit-events${query}`);
const numbers = (items: { id: string }[]) => items.map((item) => Number(item.id.slice(-12)));

/** Toutes les pages, dans l'ordre. */
async function walk(query: string): Promise<number[]> {
  const seen: number[] = [];
  let cursor = '';
  do {
    const { status, body } = await page(`?${query}${cursor}`);
    expect(status).toBe(200);
    seen.push(...numbers(body.items));
    cursor = body.nextCursor ? `&cursor=${body.nextCursor}` : '';
  } while (cursor && seen.length < 100);
  return seen;
}

describe('journal d’audit', () => {
  it('rend les entrées de la plus récente à la plus ancienne', async () => {
    const details = { title: 'Premier', reason: 'Hors périmètre' };
    await record(
      { id: 1, at: '09:00:00' },
      { id: 2, at: '09:01:00', action: 'subject_rejected', entityType: 'subject', details },
    );
    const { body } = await page('');
    expect(body).toEqual({
      items: [
        {
          id: uuid(2),
          actorId: ACTOR,
          action: 'subject_rejected',
          entityType: 'subject',
          entityId: uuid(2),
          details,
          createdAt: '2027-03-10T09:01:00.000Z',
        },
        expect.objectContaining({ id: uuid(1), details: {} }),
      ],
      nextCursor: null,
    });
  });

  it('pagine sans saut ni doublon des entrées au même instant', async () => {
    await record(...[1, 2, 3, 4, 5].map((id) => ({ id, at: '09:00:00' })));
    await record({ id: 6, at: '08:59:00' }, { id: 7, at: '09:01:00' });
    for (const limit of [1, 2, 3]) {
      expect(await walk(`limit=${limit}`), `limit ${limit}`).toEqual([7, 5, 4, 3, 2, 1, 6]);
    }
  });

  it('suit l’ordre des microsecondes, plus fines que les dates rendues', async () => {
    // Les identifiants vont à l'envers des instants : seul l'instant exact les ordonne.
    await record(
      { id: 3, at: '09:00:00.000001' },
      { id: 2, at: '09:00:00.000002' },
      { id: 1, at: '09:00:00.000003' },
    );
    expect(await walk('limit=1')).toEqual([1, 2, 3]);
  });

  it('une page juste pleine est la dernière ; 50 entrées par défaut', async () => {
    await record(...Array.from({ length: 51 }, (_, n) => ({ id: n, at: '09:00:00' })));
    const first = await page('');
    expect(first.body.items).toHaveLength(50);
    expect(first.body.nextCursor).toBe(uuid(1));
    expect((await page('?limit=51')).body.nextCursor).toBeNull();
    expect((await page(`?cursor=${uuid(1)}`)).body).toMatchObject({ nextCursor: null });
  });

  it('combine les filtres ; `from` est inclus, `to` exclu', async () => {
    await record(
      { id: 1, at: '09:00:00', entityType: 'subject', entityId: SUBJECT },
      { id: 2, at: '09:01:00', entityType: 'subject', entityId: SUBJECT, actorId: 'ens-0010' },
      { id: 3, at: '09:02:00', action: 'assignment_cancelled' },
    );
    const found = async (query: string) => numbers((await page(query)).body.items);
    expect(await found(`?entityType=subject&entityId=${SUBJECT}`)).toEqual([2, 1]);
    expect(await found('?actorId=ens-0010')).toEqual([2]);
    expect(await found('?action=assignment_cancelled')).toEqual([3]);
    expect(await found('?from=2027-03-10T09:00:00Z&to=2027-03-10T09:02:00Z')).toEqual([2, 1]);
    expect(await found('?from=2027-03-10T10:02:00%2B01:00')).toEqual([3]);
    // Le curseur reste une position même si son entrée ne passe pas les filtres.
    expect(await found(`?actorId=adm-0001&cursor=${uuid(2)}`)).toEqual([1]);
    expect(await found(`?entityId=${uuid(99)}`)).toEqual([]);
  });

  it.each([
    ['limit=0', 'limit'],
    ['limit=201', 'limit'],
    ['limit=dix', 'limit'],
    ['entityType=room', 'entityType'],
    ['entityId=123', 'entityId'],
    ['action=tout_casser', 'action'],
    ['actorId=root', 'actorId'],
    ['from=2027-03-10', 'from'],
    ['to=2027-02-30T00:00:00Z', 'to'],
    ['cursor=oups', 'cursor'],
  ])('refuse %s', async (query, field) => {
    const response = await page(`?${query}`);
    expect(response.status).toBe(422);
    expect(response.body.detail.fields).toMatchObject([{ path: `query.${field}` }]);
  });
});
