import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkStartup } from './startup';

const SECRET = 'secret-de-production-tres-long-0123456789-abcdef';

afterEach(() => vi.restoreAllMocks());

function run(env: Record<string, string | undefined>) {
  const exit = vi.fn();
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  checkStartup(env, exit as unknown as (code: number) => never);
  return { exit, error, warn };
}

describe('démarrage en production', () => {
  it('démarre avec un secret et une origine https://', () => {
    const { exit, error, warn } = run({
      NODE_ENV: 'production',
      PFE_WEB_SESSION_SECRET: SECRET,
      PFE_WEB_ORIGIN: 'https://pfe.estin.dz',
    });
    expect(exit).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('refuse de démarrer sans PFE_WEB_ORIGIN, ou avec une origine http:// publique', () => {
    for (const origin of [undefined, 'http://pfe.estin.dz']) {
      const { exit, error } = run({
        NODE_ENV: 'production',
        PFE_WEB_SESSION_SECRET: SECRET,
        PFE_WEB_ORIGIN: origin,
      });
      expect(exit).toHaveBeenCalledWith(1);
      expect(String(error.mock.calls[0]?.[0])).toContain('PFE_WEB_ORIGIN');
      vi.restoreAllMocks();
    }
  });

  it('démarre sur http://localhost (tunnel SSH), avec un avertissement', () => {
    const { exit, warn } = run({
      NODE_ENV: 'production',
      PFE_WEB_SESSION_SECRET: SECRET,
      PFE_WEB_ORIGIN: 'http://localhost:3000',
    });
    expect(exit).not.toHaveBeenCalled();
    expect(String(warn.mock.calls[0]?.[0])).toContain('PFE_WEB_ORIGIN');
  });

  it('refuse toujours de démarrer sans secret', () => {
    const { exit, error } = run({ NODE_ENV: 'production', PFE_WEB_ORIGIN: 'https://pfe.estin.dz' });
    expect(exit).toHaveBeenCalledWith(1);
    expect(String(error.mock.calls[0]?.[0])).toContain('PFE_WEB_SESSION_SECRET');
  });

  it('rien à vérifier pendant next build', () => {
    const { exit } = run({ NODE_ENV: 'production', NEXT_PHASE: 'phase-production-build' });
    expect(exit).not.toHaveBeenCalled();
  });
});
