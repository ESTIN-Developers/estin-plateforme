import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Caller } from '../common/caller.js';
import { ReferenceData } from './reference-data.js';

const caller: Caller = { personId: 'etu-0083', roles: ['student'], token: 'jeton' };
const fetchMock = vi.fn<typeof fetch>();
const answer = (status: number, body: unknown = {}) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));

describe('ReferenceData', () => {
  const reference = new ReferenceData();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('CORE_DATA_URL', 'http://noyau');
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  it.each([
    ['dep-0002', 'ai_data_science'],
    ['dep-0003', 'cybersecurity'],
    ['dep-0001', null],
  ])('déduit la spécialité du département %s', async (departmentId, specialty) => {
    answer(200, { departmentId });
    await expect(reference.specialtyOf(caller)).resolves.toBe(specialty);
  });

  it('interroge la fiche de l’appelant avec son jeton', async () => {
    answer(200, { departmentId: 'dep-0002' });
    await reference.specialtyOf(caller);
    const [url, init] = fetchMock.mock.lastCall ?? [];
    expect(url).toBe('http://noyau/api/v1/core-data/students/etu-0083');
    expect(init?.headers).toEqual({ authorization: 'Bearer jeton' });
  });

  it('ne restreint pas un étudiant inconnu du référentiel', async () => {
    answer(404);
    await expect(reference.specialtyOf(caller)).resolves.toBeNull();
  });

  it.each([401, 403, 500])('répond 503 si le référentiel répond %i', async (status) => {
    answer(status);
    await expect(reference.specialtyOf(caller)).rejects.toMatchObject({ status: 503 });
  });

  it('répond 503 si le référentiel est injoignable', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(reference.specialtyOf(caller)).rejects.toMatchObject({ status: 503 });
  });

  it('lit toutes les pages et regroupe les identifiants par 100', async () => {
    fetchMock.mockImplementation((input) => {
      const query = new URL(input as string).searchParams;
      const ids = query.get('ids')?.split(',') ?? [];
      const data = query.get('active') === 'true' ? ids.map((id) => ({ id })) : [];
      return Promise.resolve(Response.json({ data, pagination: { totalPages: 1 } }));
    });
    const ids = Array.from({ length: 150 }, (_, i) => `ens-${String(i).padStart(4, '0')}`);
    const teachers = await reference.teachers(caller, [...ids, 'ens-0000']);
    expect([...teachers.keys()].sort()).toEqual(ids);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
