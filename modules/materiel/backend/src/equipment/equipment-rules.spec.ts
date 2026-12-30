import { describe, expect, it } from 'vitest';
import { operationalState, planChange, type Situation } from './equipment-rules.js';

const at = (state: Situation['state'], currentUserId: string | null = null): Situation => ({
  state,
  currentUserId,
  locationId: 'salle-1',
});

describe('effet d’un enregistrement de matériel', () => {
  it('affecte un matériel disponible : en service, une entrée « Affectation »', () => {
    expect(planChange(at('available'), { currentUserId: 'ens-0002' })).toEqual({
      ok: true,
      next: at('in_use', 'ens-0002'),
      movements: [
        { type: 'assignment', userId: 'ens-0002', fromLocationId: null, toLocationId: null },
      ],
    });
  });

  it('rend disponible un matériel repris, avec la personne qui le rend', () => {
    const plan = planChange(at('in_use', 'ens-0002'), { state: 'in_use', currentUserId: null });
    expect(plan).toMatchObject({
      ok: true,
      next: { state: 'available', currentUserId: null },
      movements: [{ type: 'return', userId: 'ens-0002' }],
    });
  });

  it('respecte un autre état choisi au moment du retour', () => {
    const plan = planChange(at('in_use', 'ens-0002'), { state: 'retired', currentUserId: null });
    expect(plan).toMatchObject({ ok: true, next: { state: 'retired' } });
  });

  it('crée une entrée par changement : utilisateur et lieu', () => {
    const plan = planChange(at('in_use', 'ens-0002'), {
      currentUserId: 'etu-0083',
      locationId: 'atelier',
    });
    expect(plan.ok && plan.movements.map((movement) => movement.type)).toEqual([
      'assignment',
      'relocation',
    ]);
  });

  it('n’en crée aucune si rien ne change, ni pour un simple changement d’état', () => {
    expect(planChange(at('available'), { ...at('available') })).toMatchObject({ movements: [] });
    expect(planChange(at('in_use', 'ens-0002'), { state: 'broken' })).toEqual({
      ok: true,
      next: at('broken', 'ens-0002'),
      movements: [],
    });
  });

  it.each(['broken', 'under_maintenance', 'retired'] as const)(
    'refuse d’affecter un matériel %s',
    (state) => {
      expect(planChange(at(state), { currentUserId: 'ens-0002' })).toMatchObject({
        ok: false,
        field: 'currentUserId',
      });
      expect(planChange(null, { ...at(state), currentUserId: 'ens-0002' })).toMatchObject({
        ok: false,
      });
    },
  );

  it('demande de retirer l’utilisateur avant « disponible » ou « réformé »', () => {
    for (const state of ['available', 'retired'] as const) {
      expect(planChange(at('in_use', 'ens-0002'), { state })).toMatchObject({
        ok: false,
        field: 'state',
      });
    }
  });

  it('à la création, trace l’affectation mais pas la localisation de départ', () => {
    const plan = planChange(null, { ...at('available'), currentUserId: 'ens-0002' });
    expect(plan).toMatchObject({ next: { state: 'in_use' }, movements: [{ type: 'assignment' }] });
    expect(planChange(null, at('broken'))).toEqual({ ok: true, next: at('broken'), movements: [] });
  });

  it('remet en service un matériel réparé selon son utilisateur', () => {
    expect(operationalState(null)).toBe('available');
    expect(operationalState('ens-0002')).toBe('in_use');
  });
});
