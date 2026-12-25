import { matchModulePage } from '@estin/shell-ui';
import { describe, expect, it } from 'vitest';
import { ApplicationsPage } from './applications/applications-page';
import { AssignmentsPage } from './assignments/assignments-page';
import { pfeStagesModule } from './index';
import { NotificationsPage } from './notifications/notifications-page';
import { HomePage } from './pages/home-page';
import { EditSubjectPage } from './subjects/edit-subject-page';
import { NewSubjectPage } from './subjects/new-subject-page';
import { SubjectListPage } from './subjects/subject-list-page';
import { SubjectPage } from './subjects/subject-page';

describe('module pfe-stages (frontend)', () => {
  it.each([
    ['', HomePage, {}],
    ['sujets', SubjectListPage, {}],
    ['sujets/nouveau', NewSubjectPage, {}],
    ['sujets/abc', SubjectPage, { id: 'abc' }],
    ['sujets/abc/modifier', EditSubjectPage, { id: 'abc' }],
    ['candidatures', ApplicationsPage, {}],
    ['affectations', AssignmentsPage, {}],
    ['avis', NotificationsPage, {}],
  ])('ouvre la page de « %s »', (path, component, params) => {
    const match = matchModulePage(pfeStagesModule, path.split('/').filter(Boolean));
    expect(match?.page.component).toBe(component);
    expect(match?.params).toEqual(params);
  });
});
