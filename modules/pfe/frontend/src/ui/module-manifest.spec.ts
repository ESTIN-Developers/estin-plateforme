import { describe, expect, it } from 'vitest';
import { ANY_ROLE, pageAllows, type ModulePage } from './module-manifest';

const Page = () => null;
const page = (path: string): ModulePage => ({
  path,
  title: path,
  component: Page,
  roles: ANY_ROLE,
});

describe('pageAllows (N-1)', () => {
  const restricted: ModulePage = {
    ...page('enseignant/sujets'),
    roles: ['teacher', 'department-head'],
  };

  it('ANY_ROLE : la page est ouverte à tout rôle du module', () => {
    expect(pageAllows(page('avis'), ['student'])).toBe(true);
    expect(pageAllows(page('avis'), [])).toBe(true);
  });

  it('une page sans rôles (déclaration contournée) reste fermée (M-4)', () => {
    const withoutRoles = { path: 'jury', title: 'Jury', component: Page } as unknown as ModulePage;
    expect(pageAllows(withoutRoles, ['teacher', 'student', 'administration'])).toBe(false);
  });

  it('un seul des rôles déclarés suffit', () => {
    expect(pageAllows(restricted, ['teacher'])).toBe(true);
    expect(pageAllows(restricted, ['student', 'department-head'])).toBe(true);
    expect(pageAllows(restricted, ['student'])).toBe(false);
    expect(pageAllows(restricted, ['administration'])).toBe(false);
    expect(pageAllows(restricted, [])).toBe(false);
  });
});
