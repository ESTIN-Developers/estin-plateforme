import { renderToStaticMarkup } from 'react-dom/server';
import { matchModulePage } from '@estin/shell-ui';
import { describe, expect, it } from 'vitest';
import { ApplicationsPage } from './applications/applications-page';
import { AssignmentsPage } from './assignments/assignments-page';
import { DefenseDetailPage } from './defenses/defense-detail-page';
import { DefensesPage } from './defenses/defenses-page';
import { PlanningPage } from './defenses/planning-page';
import { ScheduleDefensePage } from './defenses/schedule-defense-page';
import { AuthorizationsPage } from './dossiers/authorizations-page';
import { DossierDetailPage } from './dossiers/dossier-detail-page';
import { DossiersPage } from './dossiers/dossiers-page';
import { StudentSummaryPage } from './follow-up/student-summary-page';
import { pfeIrisModule } from './index';
import { HelpPage } from './pages/help-page';
import { HomePage } from './pages/home-page';
import { EditSubjectPage } from './subjects/edit-subject-page';
import { NewSubjectPage } from './subjects/new-subject-page';
import { SubjectDetailPage } from './subjects/subject-detail-page';
import { SubjectListPage } from './subjects/subject-list-page';

describe('module pfe-iris (frontend)', () => {
  it('se déclare sous /pfe-iris avec ses routes sujets', () => {
    expect(pfeIrisModule.id).toBe('pfe-iris');
    expect(matchModulePage(pfeIrisModule, [])?.page.component).toBe(HomePage);
    expect(matchModulePage(pfeIrisModule, ['sujets'])?.page.component).toBe(SubjectListPage);
    expect(matchModulePage(pfeIrisModule, ['sujets', 'nouveau'])?.page.component).toBe(
      NewSubjectPage,
    );
    expect(matchModulePage(pfeIrisModule, ['sujets', 'abc-123'])?.page.component).toBe(
      SubjectDetailPage,
    );
    expect(matchModulePage(pfeIrisModule, ['sujets', 'abc-123'])?.params).toEqual({
      id: 'abc-123',
    });
    expect(matchModulePage(pfeIrisModule, ['sujets', 'abc-123', 'modifier'])?.page.component).toBe(
      EditSubjectPage,
    );
    expect(matchModulePage(pfeIrisModule, ['sujets', 'abc-123', 'modifier'])?.params).toEqual({
      id: 'abc-123',
    });
    expect(matchModulePage(pfeIrisModule, ['candidatures'])?.page.component).toBe(ApplicationsPage);
    expect(matchModulePage(pfeIrisModule, ['affectations'])?.page.component).toBe(AssignmentsPage);
    expect(matchModulePage(pfeIrisModule, ['dossiers'])?.page.component).toBe(DossiersPage);
    expect(matchModulePage(pfeIrisModule, ['dossiers', 'abc-123'])?.page.component).toBe(
      DossierDetailPage,
    );
    expect(matchModulePage(pfeIrisModule, ['autorisations'])?.page.component).toBe(
      AuthorizationsPage,
    );
    expect(matchModulePage(pfeIrisModule, ['planification'])?.page.component).toBe(PlanningPage);
    expect(matchModulePage(pfeIrisModule, ['soutenances'])?.page.component).toBe(DefensesPage);
    expect(
      matchModulePage(pfeIrisModule, ['soutenances', 'programmer', 'a-1'])?.page.component,
    ).toBe(ScheduleDefensePage);
    expect(matchModulePage(pfeIrisModule, ['soutenances', 'def-1'])?.page.component).toBe(
      DefenseDetailPage,
    );
    expect(matchModulePage(pfeIrisModule, ['etudiants', 'etu-0083'])?.page.component).toBe(
      StudentSummaryPage,
    );
    expect(matchModulePage(pfeIrisModule, ['etudiants', 'etu-0083'])?.params).toEqual({
      id: 'etu-0083',
    });
    expect(matchModulePage(pfeIrisModule, ['aide'])?.page.component).toBe(HelpPage);
  });

  it('affiche le titre du module au premier rendu', () => {
    const html = renderToStaticMarkup(<HomePage />);
    expect(html).toContain('<h1 class="ds-page-header__title">PFE IRIS</h1>');
    expect(html).toContain('Connexion à l&#x27;API du module…');
  });
});
