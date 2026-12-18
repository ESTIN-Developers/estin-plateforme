import { describe, expect, it } from 'vitest';
import { fakeJwt, testSession } from '../testing/tokens';
import { roleLabel, spaceOf, userOf } from './user';

describe('personne connectée', () => {
  it('lit le nom, l’identifiant et les rôles dans le jeton d’accès', () => {
    const session = testSession({
      accessToken: fakeJwt({
        person_id: 'ens-0009',
        roles: ['teacher', 'department-head'],
        name: 'Idir Saidi',
      }),
    });
    expect(userOf(session)).toEqual({
      personId: 'ens-0009',
      name: 'Idir Saidi',
      roles: ['teacher', 'department-head'],
    });
  });

  it('se rabat sur le prénom et le nom, puis l’identifiant ; sans rôles : aucun', () => {
    const named = testSession({
      accessToken: fakeJwt({ person_id: 'adm-0001', given_name: 'Sara', family_name: 'Belkacem' }),
    });
    expect(userOf(named)).toMatchObject({ name: 'Sara Belkacem', roles: [] });
    const bare = testSession({ accessToken: fakeJwt({ preferred_username: 'etu-0083' }) });
    expect(userOf(bare).name).toBe('etu-0083');
  });

  it('choisit l’espace du rôle le plus élevé (comme le tableau de bord de l’API)', () => {
    expect(spaceOf(['student'])).toBe('student');
    expect(spaceOf(['teacher'])).toBe('teacher');
    expect(spaceOf(['department-head'])).toBe('teacher');
    expect(spaceOf(['student', 'teacher'])).toBe('teacher');
    expect(spaceOf(['teacher', 'administration'])).toBe('administration');
    expect(spaceOf(['student', 'department-head', 'administration'])).toBe('administration');
    expect(spaceOf([])).toBe(null);
    expect(spaceOf(['autre'])).toBe(null);
  });

  it('nomme le rôle dans le menu du compte', () => {
    expect(roleLabel(['student'])).toBe('étudiant');
    expect(roleLabel(['teacher'])).toBe('enseignant');
    expect(roleLabel(['teacher', 'department-head'])).toBe('chef de département');
    expect(roleLabel(['teacher', 'administration'])).toBe('scolarité');
    expect(roleLabel([])).toBeUndefined();
  });
});
