import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiFailure, fakeApi, OFFICE, STUDENT, TEACHER } from '../testing/fake-api';
import { loadNames, useNames } from './use-names';

// Le cache dure le temps de la page : chaque test utilise ses propres identifiants.
const page = (...data: object[]) => ({ data });
const teachers = (ids: string, active: boolean) =>
  `GET /api/v1/core-data/teachers?ids=${ids}&pageSize=100&active=${active}`;

describe('useNames', () => {
  it('lit enseignants actifs et inactifs, étudiants et salles, et rend leur nom', async () => {
    fakeApi({
      [teachers('ens-0101,ens-0102', true)]: page({
        id: 'ens-0101',
        title: 'Dr',
        firstName: 'Lina',
        lastName: 'Ferhat',
      }),
      [teachers('ens-0101,ens-0102', false)]: page({
        id: 'ens-0102',
        title: 'Pr',
        firstName: 'Idir',
        lastName: 'Saidi',
      }),
      'GET /api/v1/core-data/students?ids=etu-0101&pageSize=100': page({
        id: 'etu-0101',
        firstName: 'Nassim',
        lastName: 'Mansouri',
      }),
      'GET /api/v1/core-data/rooms?ids=sal-101&pageSize=100&active=true': page({
        id: 'sal-101',
        label: 'Salle de soutenance',
      }),
      'GET /api/v1/core-data/rooms?ids=sal-101&pageSize=100&active=false': page(),
    });
    const ids = ['ens-0101', 'ens-0102', 'etu-0101', 'sal-101', null, 'ens-0101'];
    const { result } = renderHook(() => useNames(OFFICE, ids));
    await waitFor(() => {
      expect(result.current('ens-0101')).toBe('Dr Lina Ferhat');
      expect(result.current('ens-0102')).toBe('Pr Idir Saidi');
      expect(result.current('etu-0101')).toBe('Nassim Mansouri');
      expect(result.current('sal-101')).toBe('Salle de soutenance');
    });
  });

  it('demande les identifiants par lots de 100', async () => {
    const calls = fakeApi({});
    const ids = Array.from({ length: 150 }, (_, i) => `etu-${String(2000 + i)}`);
    renderHook(() => useNames(TEACHER, ids));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls.map((call) => call.route.split(',').length)).toEqual([100, 50]);
  });

  it('ne demande jamais d’étudiants pour un étudiant', () => {
    const calls = fakeApi({});
    const { result } = renderHook(() => useNames(STUDENT, ['etu-0102', STUDENT.personId]));
    expect(calls).toHaveLength(0);
    expect(result.current('etu-0102')).toBe('etu-0102');
    expect(result.current(STUDENT.personId)).toBe('Karim Ouali');
  });

  it('nomme la scolarité sans la chercher dans le référentiel', () => {
    fakeApi({ 'GET /api/v1/core-data/teachers': page() });
    const { result } = renderHook(() => useNames(TEACHER, ['adm-0001']));
    expect(result.current('adm-0001')).toBe('Scolarité');
  });

  it('garde l’identifiant d’un inconnu sans le redemander', async () => {
    const calls = fakeApi({
      [teachers('ens-0103', true)]: page(),
      [teachers('ens-0103', false)]: page(),
    });
    const first = renderHook(() => useNames(TEACHER, ['ens-0103']));
    await waitFor(() => expect(calls).toHaveLength(2));
    first.rerender();
    renderHook(() => useNames(TEACHER, ['ens-0103']));
    expect(first.result.current('ens-0103')).toBe('ens-0103');
    expect(calls).toHaveLength(2);
  });

  it('garde l’identifiant si le référentiel est indisponible, et réessaie ensuite', async () => {
    const down = apiFailure(503, 'SERVICE_UNAVAILABLE', 'Indisponible.');
    const calls = fakeApi({
      [teachers('ens-0104', true)]: down,
      [teachers('ens-0104', false)]: down,
    });
    const first = renderHook(() => useNames(TEACHER, ['ens-0104']));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(first.result.current('ens-0104')).toBe('ens-0104');
    renderHook(() => useNames(TEACHER, ['ens-0104']));
    await waitFor(() => expect(calls).toHaveLength(4));
  });
});

describe('loadNames', () => {
  it('rend les noms une fois lus, et échoue si le référentiel ne répond pas', async () => {
    const down = apiFailure(503, 'SERVICE_UNAVAILABLE', 'Indisponible.');
    fakeApi({ 'GET /api/v1/core-data/students?ids=etu-0105&pageSize=100': down });
    await expect(loadNames(OFFICE, ['etu-0105'])).rejects.toThrow('Indisponible.');
    fakeApi({
      'GET /api/v1/core-data/students?ids=etu-0105&pageSize=100': page({
        id: 'etu-0105',
        firstName: 'Sara',
        lastName: 'Amrani',
      }),
    });
    const name = await loadNames(OFFICE, ['etu-0105']);
    expect(name('etu-0105')).toBe('Sara Amrani');
  });
});
