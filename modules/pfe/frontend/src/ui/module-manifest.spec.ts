// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  ANY_ROLE,
  defineModule,
  matchModulePage,
  pageAllows,
  type ModulePage,
} from './module-manifest';

const Page = () => null;
const page = (path: string, title = path): ModulePage => ({
  path,
  title,
  component: Page,
  roles: ANY_ROLE,
});

describe('defineModule', () => {
  it('renvoie le manifeste tel quel', () => {
    const manifest = { id: 'pfe', label: 'PFE', pages: [page('')] };
    expect(defineModule(manifest)).toBe(manifest);
  });

  it('refuse un identifiant qui n’est pas en kebab-case', () => {
    expect(() => defineModule({ id: 'Pfe', label: 'PFE', pages: [] })).toThrow(
      'Identifiant de module invalide',
    );
    expect(() => defineModule({ id: 'pfe_', label: 'PFE', pages: [] })).toThrow();
  });

  it('refuse une page sans rôles déclarés, ou avec une liste vide (M-4)', () => {
    const withoutRoles = { path: 'jury', title: 'Jury', component: Page } as unknown as ModulePage;
    expect(() => defineModule({ id: 'pfe', label: 'PFE', pages: [withoutRoles] })).toThrow(
      'La page «\u00a0jury\u00a0» du module «\u00a0pfe\u00a0» ne déclare pas ses rôles',
    );
    expect(() =>
      defineModule({ id: 'pfe', label: 'PFE', pages: [{ ...page('jury'), roles: [] }] }),
    ).toThrow('ne déclare pas ses rôles');
  });

  it('refuse deux pages au même chemin, barres obliques comprises', () => {
    expect(() =>
      defineModule({ id: 'pfe', label: 'PFE', pages: [page('avis'), page('/avis/')] }),
    ).toThrow('deux pages avec le même chemin');
  });
});

describe('matchModulePage', () => {
  const manifest = defineModule({
    id: 'pfe',
    label: 'PFE',
    pages: [
      page('', 'Accueil'),
      page('etudiant/sujets', 'Catalogue'),
      page('etudiant/sujets/:ref', 'Sujet'),
      page('scolarite/soutenances/nouvelle/:id', 'Programmer'),
      page('scolarite/soutenances/:ref', 'Soutenance'),
    ],
  });

  it('trouve l’accueil sans segment', () => {
    expect(matchModulePage(manifest, [])).toEqual({ page: manifest.pages[0], params: {} });
  });

  it('trouve une page et décode ses paramètres', () => {
    const match = matchModulePage(manifest, ['etudiant', 'sujets', 'PFE%202027']);
    expect(match?.page.title).toBe('Sujet');
    expect(match?.params).toEqual({ ref: 'PFE 2027' });
  });

  it('préfère un segment fixe déclaré avant un paramètre', () => {
    expect(matchModulePage(manifest, ['etudiant', 'sujets'])?.page.title).toBe('Catalogue');
    expect(
      matchModulePage(manifest, ['scolarite', 'soutenances', 'nouvelle', '7'])?.params,
    ).toEqual({ id: '7' });
    expect(matchModulePage(manifest, ['scolarite', 'soutenances', 'S-0412'])?.params).toEqual({
      ref: 'S-0412',
    });
  });

  it('paramètre mal encodé (segment déjà décodé : /etudiant/sujets/%25 → « % ») : aucune page, pas d’exception', () => {
    expect(() => matchModulePage(manifest, ['etudiant', 'sujets', '%'])).not.toThrow();
    expect(matchModulePage(manifest, ['etudiant', 'sujets', '%'])).toBeUndefined();
    expect(matchModulePage(manifest, ['scolarite', 'soutenances', '%E0%A4%A'])).toBeUndefined();
    // Un segment fixe déclaré avant reste trouvé.
    expect(matchModulePage(manifest, ['etudiant', 'sujets'])?.page.title).toBe('Catalogue');
  });

  it('ne trouve rien pour un chemin inconnu ou de longueur différente', () => {
    expect(matchModulePage(manifest, ['inconnu'])).toBeUndefined();
    expect(matchModulePage(manifest, ['etudiant', 'sujets', 'PFE-2027-014', 'x'])).toBeUndefined();
  });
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
