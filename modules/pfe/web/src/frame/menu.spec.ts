import { describe, expect, it } from 'vitest';
import { spaceOf } from '../auth/user';
import { menuFor, parseCounters, unreadCount } from './menu';

const labels = (entries: { label: string; href: string }[]) =>
  entries.map(({ label, href }) => [label, href]);

describe('menu de gauche par rôle', () => {
  // Un libellé par page : celui du titre de la page, sauf titre de plus de 22 caractères (le titre
  // commence alors par le mot du menu). L'accueil garde « Accueil » / « Tableau de bord ».
  it('étudiant : libellés des titres des pages, chemins actuels', () => {
    expect(labels(menuFor('student', {}))).toEqual([
      ['Accueil', '/pfe'],
      // Le nombre compte les sujets avec une place libre : le lien ouvre le catalogue ainsi filtré.
      ['Sujets de PFE', '/pfe/etudiant/sujets?places=libres'],
      ['Mes candidatures', '/pfe/etudiant/candidatures'],
      ['Mon PFE', '/pfe/etudiant/pfe'],
    ]);
  });

  it('enseignant et chef de département', () => {
    expect(labels(menuFor('teacher', {}))).toEqual([
      ['Accueil', '/pfe'],
      ['Mes sujets', '/pfe/enseignant/sujets'],
      // Le nombre compte les candidatures en attente : le lien ouvre la liste ainsi filtrée.
      ['Candidatures reçues', '/pfe/enseignant/candidatures?statut=pending'],
      ['Étudiants encadrés', '/pfe/enseignant/encadres'],
      ['Mes jurys', '/pfe/enseignant/jurys'],
    ]);
  });

  it('administration (scolarité)', () => {
    expect(labels(menuFor('administration', {}))).toEqual([
      ['Tableau de bord', '/pfe'],
      ['Sujets proposés', '/pfe/administration/sujets'],
      ['État des affectations', '/pfe/administration/affectations'],
      // Le nombre compte les dossiers complets à programmer : le lien ouvre ce filtre.
      ['Suivi des dossiers', '/pfe/administration/dossiers?filtre=complete'],
      ['Soutenances', '/pfe/administration/soutenances'],
      ['Journal des opérations', '/pfe/administration/journal'],
      ['Paramètres', '/pfe/administration/parametres'],
    ]);
  });

  it('un compte à plusieurs rôles a le menu du rôle le plus élevé', () => {
    const admin = spaceOf(['student', 'teacher', 'administration']);
    expect(admin).toBe('administration');
    expect(admin && menuFor(admin, {})[0]?.label).toBe('Tableau de bord');
    const teacher = spaceOf(['student', 'department-head']);
    expect(teacher).toBe('teacher');
    expect(teacher && menuFor(teacher, {})[1]?.label).toBe('Mes sujets');
  });
});

describe('nombres du menu (compteurs du tableau de bord)', () => {
  it('étudiant : sujets et candidatures en attente', () => {
    const menu = menuFor('student', { notifications: 4, subjects: 12, applications: 2 });
    expect(menu.map((entry) => entry.count)).toEqual([undefined, 12, 2, undefined]);
    // Ce que compte le nombre des sujets, dit aux lecteurs d'écran.
    expect(menu.map((entry) => entry.countLabel)).toEqual([
      undefined,
      'avec une place libre',
      undefined,
      undefined,
    ]);
  });

  it('enseignant : sujets, candidatures, encadrés, jurys', () => {
    const menu = menuFor('teacher', { subjects: 3, applications: 5, supervised: 2, juries: 4 });
    expect(menu.map((entry) => entry.count)).toEqual([undefined, 3, 5, 2, 4]);
    // Ce que comptent les nombres qui ne comptent pas toute la liste ouverte.
    expect(menu.map((entry) => entry.countLabel)).toEqual([
      undefined,
      'non refusés',
      'en attente',
      undefined,
      undefined,
    ]);
  });

  it('administration : sujets à vérifier, affectations, dossiers, soutenances ; ni journal ni paramètres', () => {
    const menu = menuFor('administration', {
      subjects: 6,
      assignments: 9,
      projects: 1,
      defenses: 7,
    });
    expect(menu.map((entry) => entry.count)).toEqual([undefined, 6, 9, 1, 7, undefined, undefined]);
    expect(menu.map((entry) => entry.countLabel)).toEqual([
      undefined,
      'à vérifier',
      'sans affectation',
      'à programmer',
      'programmées',
      undefined,
      undefined,
    ]);
  });

  it('accorde au singulier ce que compte un nombre de 1 (N-7)', () => {
    expect(menuFor('administration', { defenses: 1 })[4]?.countLabel).toBe('programmée');
    expect(menuFor('administration', { defenses: 2 })[4]?.countLabel).toBe('programmées');
    expect(menuFor('teacher', { subjects: 1 })[1]?.countLabel).toBe('non refusé');
    expect(menuFor('teacher', { subjects: 2 })[1]?.countLabel).toBe('non refusés');
  });

  it('pas de nombre plutôt qu’un nombre faux : absent, nul ou d’un autre rôle', () => {
    // `assignments` absent quand le référentiel ne répond pas ; zéro n'est pas affiché.
    const admin = menuFor('administration', { subjects: 0, projects: 2 });
    expect(admin.map((entry) => entry.count)).toEqual([
      undefined,
      undefined,
      undefined,
      2,
      undefined,
      undefined,
      undefined,
    ]);
    // Compteurs d'un autre rôle : aucun ne correspond aux entrées de l'étudiant.
    expect(
      menuFor('student', { supervised: 3, juries: 1 }).every((e) => e.count === undefined),
    ).toBe(true);
    expect(menuFor('teacher', {}).every((entry) => entry.count === undefined)).toBe(true);
  });

  it('avis non lus pour le lien de l’en-tête', () => {
    expect(unreadCount({ notifications: 3 })).toBe(3);
    expect(unreadCount({ notifications: 0 })).toBeUndefined();
    expect(unreadCount({})).toBeUndefined();
  });

  it('ne garde que les nombres de la réponse de l’API', () => {
    expect(parseCounters({ notifications: 2, subjects: '3', assignments: null })).toEqual({
      notifications: 2,
    });
    expect(parseCounters(null)).toEqual({});
    expect(parseCounters([1, 2])).toEqual({});
  });
});
