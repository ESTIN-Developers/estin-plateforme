import { ApiException } from '@estin/shell-nest';
import { describe, expect, it } from 'vitest';
import {
  matches,
  normalize,
  orderByIds,
  paginate,
  QueryReader,
  sortItems,
  toSearchParams,
  unique,
} from './query.js';

function expectValidation(run: () => unknown, path: string): void {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiException);
    const body = (error as ApiException).body;
    expect(body.code).toBe('VALIDATION_FAILED');
    const detail = body.detail as { fields: Array<{ path: string }> };
    expect(detail.fields[0]?.path).toBe(path);
    return;
  }
  throw new Error('Une erreur de validation était attendue.');
}

describe('couche de requête commune (P2-S2-03)', () => {
  it('normalise la casse et les accents', () => {
    expect(normalize('Béjaïa')).toBe('bejaia');
    expect(matches('bejaia', 'Béjaïa')).toBe(true);
    expect(matches('algebre', ['Algèbre linéaire'])).toBe(true);
    expect(matches('ouali', 'Ouali')).toBe(true);
    expect(matches('absent', 'Ouali')).toBe(false);
  });

  it('dédoublonne les identifiants en conservant l’ordre', () => {
    expect(unique(['etu-0002', 'etu-0001', 'etu-0002'])).toEqual(['etu-0002', 'etu-0001']);
  });

  it('préserve l’ordre demandé pour ?ids=', () => {
    // Le filtrage `WHERE id IN (...)` est fait par la base ; la fonction ne réordonne que les lignes reçues.
    const items = [{ id: 'a' }, { id: 'c' }];
    expect(orderByIds(items, ['c', 'a']).map((item) => item.id)).toEqual(['c', 'a']);
  });

  it('trie les capacités numériquement puis par identifiant', () => {
    const rooms = [
      { id: 'sal-b', capacity: 100 },
      { id: 'sal-a', capacity: 24 },
      { id: 'sal-c', capacity: 24 },
    ];
    expect(sortItems(rooms, 'capacity', 1).map((room) => room.id)).toEqual([
      'sal-a',
      'sal-c',
      'sal-b',
    ]);
  });

  it('renvoie totalPages = 0 pour une liste vide', () => {
    expect(paginate([], 1, 20)).toEqual({
      data: [],
      pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
  });

  it('refuse pageSize > 100 avec le chemin query.pageSize', () => {
    const reader = new QueryReader(new URLSearchParams('pageSize=101'), ['pageSize']);
    expectValidation(() => reader.pageSize(), 'query.pageSize');
  });

  it('refuse un paramètre inconnu', () => {
    expectValidation(() => new QueryReader('foo=bar', ['page']), 'query.foo');
  });

  it('refuse plus de 100 identifiants', () => {
    const ids = Array.from({ length: 101 }, (_, index) => `etu-${index}`).join(',');
    const reader = new QueryReader(new URLSearchParams({ ids }), ['ids']);
    expectValidation(() => reader.list('ids', { max: 100 }), 'query.ids');
  });

  it('accepte une valeur booléenne stricte et refuse le reste', () => {
    const reader = new QueryReader(new URLSearchParams('active=false'), ['active']);
    expect(reader.bool('active', true)).toBe(false);
    const invalidReader = new QueryReader(new URLSearchParams('active=0'), ['active']);
    expectValidation(() => invalidReader.bool('active', true), 'query.active');
  });

  it('convertit les paramètres répétés de Nest en URLSearchParams', () => {
    const params = toSearchParams({ ids: ['etu-0001', 'etu-0002'], page: '2' });
    expect(params.getAll('ids')).toEqual(['etu-0001', 'etu-0002']);
    expect(params.get('page')).toBe('2');
  });
});
