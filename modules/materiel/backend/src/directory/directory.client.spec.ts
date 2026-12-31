import { afterEach, describe, expect, it, vi } from 'vitest';
import { runWithCallerToken } from './caller-token.js';
import { DirectoryClient } from './directory.client.js';

const person = (id: string, lastName: string) => ({ id, firstName: 'Test', lastName });

function answer(respond: (url: string, init: RequestInit) => Response) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push(url);
    return respond(url, init);
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('noms du référentiel', () => {
  it('résout étudiants et enseignants avec le jeton de l’appelant, sans appel pour adm-…', async () => {
    const tokens: unknown[] = [];
    const calls = answer((url, init) => {
      tokens.push((init.headers as Record<string, string>)['authorization']);
      return Response.json({
        data: [url.includes('students') ? person('etu-0083', 'Un') : person('ens-0010', 'Deux')],
      });
    });
    const people = await runWithCallerToken('jeton', () =>
      new DirectoryClient().resolve(['etu-0083', 'ens-0010', 'adm-0001', null, 'etu-0083']),
    );
    expect(people.ref('etu-0083').name).toBe('Test Un');
    expect(people.ref('ens-0010').name).toBe('Test Deux');
    expect(people.ref('adm-0001')).toEqual({ id: 'adm-0001', name: null });
    expect(calls).toHaveLength(2);
    expect(new Set(tokens)).toEqual(new Set(['Bearer jeton']));
  });

  it('ignore la fiche d’exemple de la maquette Prism, qui n’est pas celle demandée', async () => {
    answer(() => Response.json({ data: [person('etu-0083', 'Exemple')] }));
    const { person: found, status } = await new DirectoryClient().lookup('etu-0055');
    expect(found.name).toBeNull();
    expect(status).toBe('unknown');
  });

  it('cherche un enseignant qui n’est plus en activité', async () => {
    answer((url) =>
      Response.json({ data: url.includes('active=false') ? [person('ens-0005', 'Ancien')] : [] }),
    );
    expect((await new DirectoryClient().lookup('ens-0005')).person.name).toBe('Test Ancien');
  });

  it('garde l’identifiant si le référentiel refuse ou ne répond pas', async () => {
    answer(() => new Response(null, { status: 403 }));
    expect((await new DirectoryClient().resolve(['etu-0083'])).ref('etu-0083').name).toBeNull();
    vi.stubGlobal('fetch', () => Promise.reject(new Error('ECONNREFUSED')));
    expect((await new DirectoryClient().lookup('ens-0010')).status).toBe('unavailable');
  });
});
