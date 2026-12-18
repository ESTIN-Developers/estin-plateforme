import { describe, expect, it, vi } from 'vitest';
import { loadCounters } from './counters';

describe('chargement des nombres du menu', () => {
  it('appelle l’API avec le jeton de la session', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      Response.json({ notifications: 1, subjects: 4 }),
    );
    expect(await loadCounters('http://api.test:3333', 'jeton', fetchImpl)).toEqual({
      notifications: 1,
      subjects: 4,
    });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('http://api.test:3333/api/v1/pfe/dashboard/counters');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer jeton');
  });

  it('rend des compteurs vides si l’API refuse, échoue ou ne répond pas', async () => {
    const refused = vi.fn<typeof fetch>(async () => new Response('{}', { status: 401 }));
    const down = vi.fn<typeof fetch>(async () => {
      throw new TypeError('fetch failed');
    });
    const garbage = vi.fn<typeof fetch>(async () => new Response('pas du JSON'));
    expect(await loadCounters('http://api.test', 't', refused)).toEqual({});
    expect(await loadCounters('http://api.test', 't', down)).toEqual({});
    expect(await loadCounters('http://api.test', 't', garbage)).toEqual({});
  });
});
