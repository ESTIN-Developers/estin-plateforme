import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpReferenceDataClient } from './reference-data.client.js';

describe('HttpReferenceDataClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('relaie le jeton Bearer vers CORE_DATA_URL et lit l’année courante', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            { id: 'au-2025-2026', label: '2025-2026', status: 'archived', semesters: [] },
            { id: 'au-2026-2027', label: '2026-2027', status: 'current', semesters: [] },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = new HttpReferenceDataClient('http://core-data.local:4011');
    const current = await client.getCurrentAcademicYear('tok-caller');
    expect(current.id).toBe('au-2026-2027');
    expect(fetchMock).toHaveBeenCalledWith(
      'http://core-data.local:4011/api/v1/core-data/academic-years',
      {
        headers: {
          Accept: 'application/json',
          Authorization: 'Bearer tok-caller',
        },
      },
    );
  });

  it('renvoie null sur 404 et 503 PFE_IRIS_REFERENCE_UNAVAILABLE en cas de panne', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockRejectedValueOnce(new Error('network down'));

    const client = new HttpReferenceDataClient('http://core-data.local:4011');
    expect(await client.getStudent('tok', 'etu-9999')).toBeNull();
    await expect(client.getTeacher('tok', 'ens-0001')).rejects.toMatchObject({
      body: { code: 'PFE_IRIS_REFERENCE_UNAVAILABLE' },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
