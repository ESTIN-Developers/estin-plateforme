import { ApiClientError } from './ui';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useApiData } from './use-api-data';

describe('useApiData', () => {
  it('garde l’erreur de l’API pour que la page en affiche les champs', async () => {
    const error = new ApiClientError(422, {
      code: 'VALIDATION_FAILED',
      message: 'La requête contient des champs invalides.',
      detail: { fields: [{ path: 'query.q', rule: 'MAX_LENGTH', message: 'Trop long.' }] },
    });
    const load = vi.fn(() => Promise.reject(error));
    const { result } = renderHook(() => useApiData(load));
    await waitFor(() => expect(result.current.state.status).toBe('error'));
    expect(result.current.state).toEqual({
      status: 'error',
      error,
      message: 'La requête contient des champs invalides.',
    });
  });

  it('recharge à la demande', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('réseau')).mockResolvedValue(['ok']);
    const { result } = renderHook(() => useApiData(load));
    await waitFor(() => expect(result.current.state.status).toBe('error'));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.state).toEqual({ status: 'ready', data: ['ok'] }));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('transforme une exception levée par `load` en état d’erreur', async () => {
    const load = () => {
      throw new Error('bogue');
    };
    const { result } = renderHook(() => useApiData(load));
    await waitFor(() => expect(result.current.state.status).toBe('error'));
  });
});
