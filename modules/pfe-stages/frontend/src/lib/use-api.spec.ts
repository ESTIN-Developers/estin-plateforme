import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiFailure, fakeApi } from '../testing/fake-api';
import { useApi } from './use-api';

/** Réponse que le test livre quand il veut. */
function deferred() {
  let resolve: (response: Response) => void = () => undefined;
  const promise = new Promise<Response>((done) => (resolve = done));
  return { promise, answer: (body: unknown) => resolve(Response.json(body)) };
}

describe('useApi', () => {
  it('lit la ressource', async () => {
    fakeApi({ 'GET /api/v1/a': { value: 1 } });
    const { result } = renderHook(() => useApi<{ value: number }>('/api/v1/a'));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual({ value: 1 }));
    expect(result.current.loading).toBe(false);
  });

  it('ne demande rien tant que le chemin est nul', () => {
    const calls = fakeApi({});
    const { result } = renderHook(() => useApi(null));
    expect(result.current.loading).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('ignore la réponse d’un chemin abandonné, même arrivée en dernier', async () => {
    const first = deferred();
    const second = deferred();
    fakeApi({ 'GET /api/v1/a': () => first.promise, 'GET /api/v1/b': () => second.promise });
    const { result, rerender } = renderHook(({ path }) => useApi<string>(path), {
      initialProps: { path: '/api/v1/a' },
    });
    rerender({ path: '/api/v1/b' });
    await act(async () => second.answer('b'));
    await act(async () => first.answer('a'));
    expect(result.current.data).toBe('b');
  });

  it('n’affiche pas les données d’un autre chemin pendant la lecture du nouveau', async () => {
    fakeApi({ 'GET /api/v1/a': 'a', 'GET /api/v1/b': () => deferred().promise });
    const { result, rerender } = renderHook(({ path }) => useApi<string>(path), {
      initialProps: { path: '/api/v1/a' },
    });
    await waitFor(() => expect(result.current.data).toBe('a'));
    rerender({ path: '/api/v1/b' });
    expect(result.current).toMatchObject({ data: undefined, loading: true });
  });

  it('garde les données pendant un rechargement et après son échec', async () => {
    let answer: unknown = 'avant';
    fakeApi({ 'GET /api/v1/a': () => answer });
    const { result } = renderHook(() => useApi<string>('/api/v1/a'));
    await waitFor(() => expect(result.current.data).toBe('avant'));
    answer = apiFailure(503, 'SERVICE_UNAVAILABLE', 'Service indisponible.');
    act(() => result.current.reload());
    expect(result.current).toMatchObject({ data: 'avant', loading: true });
    await waitFor(() => expect(result.current.error?.message).toBe('Service indisponible.'));
    expect(result.current.data).toBe('avant');
  });
});
