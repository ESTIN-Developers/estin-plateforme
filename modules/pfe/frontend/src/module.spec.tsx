// @vitest-environment node
// Environnement Node : manifeste, rendu serveur et lecture de contracts/pages.json (`node:fs`).
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { defineModule } from '@estin/shell-ui';
import { ANY_ROLE, matchModulePage, type ModulePageProps } from './ui';
import type { ComponentType } from 'react';
import { describe, expect, it } from 'vitest';
import { pfeModule } from './index';
import { PFE_PAGES } from './pages';
import { AdminActivityLogPage } from './pages/administration/activity-log-page';
import { AdminAssignmentsPage } from './pages/administration/assignments-page';
import { AdminDefensePage } from './pages/administration/defense-page';
import { AdminDefensesPage } from './pages/administration/defenses-page';
import { AdminProjectsPage } from './pages/administration/projects-page';
import { AdminSchedulePage } from './pages/administration/schedule-page';
import { AdminSettingsPage } from './pages/administration/settings-page';
import { AdminSubjectPage } from './pages/administration/subject-page';
import { AdminSubjectsPage } from './pages/administration/subjects-page';
import { HomePage } from './pages/home/home-page';
import { StudentSubjectPage } from './pages/student/subject-page';
import { TeacherApplicationsPage } from './pages/teacher/applications-page';
import { TeacherDefensePage } from './pages/teacher/defense-page';
import { TeacherJuriesPage } from './pages/teacher/juries-page';
import { TeacherNewSubjectPage } from './pages/teacher/new-subject-page';
import { TeacherSubjectPage } from './pages/teacher/subject-page';
import { TeacherSubjectsPage } from './pages/teacher/subjects-page';
import { TeacherSupervisedPage } from './pages/teacher/supervised-page';
import { TeacherSupervisedProjectPage } from './pages/teacher/supervised-project-page';

/** Pages telles qu'écrites, avant l'enveloppe de la coque (`withSpace`, testée à part). */
const bare = defineModule({ id: 'pfe', label: 'PFE', pages: PFE_PAGES });

describe('module pfe (frontend)', () => {
  it('se déclare sous /pfe avec une page d’accueil', () => {
    expect(pfeModule.id).toBe('pfe');
    expect(pfeModule.label).toBe('PFE');
    expect(matchModulePage(bare, [])?.page.component).toBe(HomePage);
  });

  it('déclare l’accueil, les avis et les pages de l’étudiant, de l’enseignant et de la scolarité', () => {
    expect(pfeModule.pages.map((page) => [page.path, page.title])).toEqual([
      ['', "Projets de fin d'études"],
      ['avis', 'Avis'],
      ['etudiant/sujets', 'Sujets de PFE'],
      ['etudiant/sujets/:ref', 'Sujet de PFE'],
      ['etudiant/candidatures', 'Mes candidatures'],
      ['etudiant/pfe', 'Mon PFE'],
      ['enseignant/sujets', 'Mes sujets'],
      ['enseignant/sujets/nouveau', 'Proposer un sujet'],
      ['enseignant/sujets/:ref', 'Mon sujet'],
      ['enseignant/candidatures', 'Candidatures reçues'],
      ['enseignant/encadres', 'Étudiants encadrés'],
      ['enseignant/encadres/:id', 'Dossier encadré'],
      ['enseignant/jurys', 'Mes jurys'],
      ['enseignant/jurys/:ref', 'Soutenance'],
      ['administration/sujets', 'Sujets proposés'],
      ['administration/sujets/:ref', 'Examen du sujet'],
      ['administration/affectations', 'État des affectations'],
      ['administration/dossiers', 'Suivi des dossiers'],
      ['administration/soutenances', 'Soutenances par jour'],
      ['administration/soutenances/:ref', 'Soutenance'],
      ['administration/soutenances/programmer/:id', 'Programmer une soutenance'],
      ['administration/journal', 'Journal des opérations'],
      ['administration/parametres', 'Paramètres de la campagne'],
    ]);
  });

  it('résout les pages de l’enseignant, « nouveau » avant la cote d’un sujet', () => {
    expect(matchModulePage(bare, ['enseignant', 'sujets', 'nouveau'])?.page.component).toBe(
      TeacherNewSubjectPage,
    );
    const subject = matchModulePage(bare, ['enseignant', 'sujets', 'PFE-2027-014']);
    expect(subject?.page.component).toBe(TeacherSubjectPage);
    expect(subject?.params).toEqual({ ref: 'PFE-2027-014' });
    const project = matchModulePage(bare, ['enseignant', 'encadres', '7']);
    expect(project?.page.component).toBe(TeacherSupervisedProjectPage);
    expect(project?.params).toEqual({ id: '7' });
    const defense = matchModulePage(bare, ['enseignant', 'jurys', 'S-0412']);
    expect(defense?.page.component).toBe(TeacherDefensePage);
    expect(defense?.params).toEqual({ ref: 'S-0412' });
  });

  it('résout les pages de la scolarité et leurs paramètres', () => {
    const subject = matchModulePage(bare, ['administration', 'sujets', 'PFE-2027-014']);
    expect(subject?.page.component).toBe(AdminSubjectPage);
    expect(subject?.params).toEqual({ ref: 'PFE-2027-014' });
    const defense = matchModulePage(bare, ['administration', 'soutenances', 'S-0412']);
    expect(defense?.page.component).toBe(AdminDefensePage);
    expect(defense?.params).toEqual({ ref: 'S-0412' });
    const schedule = matchModulePage(bare, ['administration', 'soutenances', 'programmer', '12']);
    expect(schedule?.page.component).toBe(AdminSchedulePage);
    expect(schedule?.params).toEqual({ id: '12' });
  });

  it('réserve chaque espace à ses rôles ; accueil et avis à tous (N-1)', () => {
    const rolesOf = (prefix: string) =>
      new Set(
        PFE_PAGES.filter((page) => page.path.startsWith(prefix)).map((page) =>
          JSON.stringify(page.roles),
        ),
      );
    expect(rolesOf('etudiant/')).toEqual(new Set([JSON.stringify(['student'])]));
    expect(rolesOf('enseignant/')).toEqual(
      new Set([JSON.stringify(['teacher', 'department-head'])]),
    );
    expect(rolesOf('administration/')).toEqual(new Set([JSON.stringify(['administration'])]));
    for (const path of ['', 'avis']) {
      expect(PFE_PAGES.find((page) => page.path === path)?.roles).toBe(ANY_ROLE);
    }
  });

  it('chaque page déclare ses rôles ; seuls l’accueil et les avis sont ouverts à tous (M-4)', () => {
    for (const page of PFE_PAGES) {
      const declared =
        page.roles === ANY_ROLE || (Array.isArray(page.roles) && page.roles.length > 0);
      expect(declared, `rôles de « ${page.path} »`).toBe(true);
    }
    expect(PFE_PAGES.filter((page) => page.roles === ANY_ROLE).map((page) => page.path)).toEqual([
      '',
      'avis',
    ]);
  });

  it('déclare exactement les pages de contracts/pages.json (liste unique des pages, R41)', () => {
    // Lu par `node:fs` : la règle @nx/enforce-module-boundaries interdit d'importer un fichier hors
    // du paquet par un chemin relatif. Les entrées Nx de la cible test comprennent contracts/ : un
    // changement de pages.json relance ce test. Le backend vérifie ses liens des avis sur le même
    // fichier (notification-links.spec.ts).
    const modulePages: unknown = JSON.parse(
      readFileSync(new URL('../../contracts/pages.json', import.meta.url), 'utf8'),
    );
    expect(pfeModule.pages.map((page) => page.path)).toEqual(modulePages);
  });

  it('passe la cote du sujet à sa page', () => {
    const match = matchModulePage(bare, ['etudiant', 'sujets', 'PFE-2027-014']);
    expect(match?.page.component).toBe(StudentSubjectPage);
    expect(match?.params).toEqual({ ref: 'PFE-2027-014' });
  });

  it('affiche le titre de l’accueil au premier rendu (rendu serveur)', () => {
    const html = renderToStaticMarkup(<HomePage />);
    expect(html).toContain('<h1 class="ds-page-header__title">Projets de fin d&#x27;études</h1>');
    expect(html).toContain('Chargement du tableau de bord…');
  });

  it('rend les pages de l’enseignant côté serveur, sans lire l’adresse du navigateur', () => {
    const pages: [ComponentType<ModulePageProps>, Record<string, string>, string][] = [
      [TeacherSubjectsPage, {}, 'Mes sujets'],
      [TeacherNewSubjectPage, {}, 'Proposer un sujet'],
      [TeacherSubjectPage, { ref: 'PFE-2027-014' }, 'Sujet PFE-2027-014'],
      [TeacherApplicationsPage, {}, 'Candidatures reçues'],
      [TeacherSupervisedPage, {}, 'Étudiants encadrés'],
      [TeacherSupervisedProjectPage, { id: '7' }, 'Dossier encadré'],
      [TeacherJuriesPage, {}, 'Mes jurys'],
      [TeacherDefensePage, { ref: 'S-0412' }, 'Soutenance S-0412'],
    ];
    for (const [Page, params, title] of pages) {
      const html = renderToStaticMarkup(<Page params={params} />);
      expect(html).toContain(`<h1 class="ds-page-header__title">${title}</h1>`);
    }
    expect(renderToStaticMarkup(<TeacherApplicationsPage />)).toContain(
      'Chargement des candidatures…',
    );
  });

  it('rend les pages de la scolarité côté serveur, sans lire l’adresse du navigateur', () => {
    const pages: [ComponentType<ModulePageProps>, Record<string, string>, string][] = [
      [AdminSubjectsPage, {}, 'Sujets proposés'],
      [AdminSubjectPage, { ref: 'PFE-2027-014' }, 'Sujet PFE-2027-014'],
      [AdminAssignmentsPage, {}, 'État des affectations'],
      [AdminProjectsPage, {}, 'Suivi des dossiers'],
      [AdminDefensesPage, {}, 'Soutenances par jour'],
      [AdminDefensePage, { ref: 'S-0412' }, 'Soutenance S-0412'],
      [AdminSchedulePage, { id: '7' }, 'Programmer une soutenance'],
      [AdminActivityLogPage, {}, 'Journal des opérations'],
      [AdminSettingsPage, {}, 'Paramètres de la campagne'],
    ];
    for (const [Page, params, title] of pages) {
      const html = renderToStaticMarkup(<Page params={params} />);
      expect(html).toContain(`<h1 class="ds-page-header__title">${title}</h1>`);
    }
    expect(renderToStaticMarkup(<AdminAssignmentsPage />)).toContain(
      'Chargement de l’état des affectations…',
    );
  });
});
