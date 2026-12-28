import { matchModulePage } from '@estin/shell-ui';
import { describe, expect, it } from 'vitest';
import { FileListPage } from '../files/file-list-page';
import { FilePage } from '../files/file-page';
import { pfeStagesModule } from '../index';
import { DefenseListPage } from './defense-list-page';
import { DefensePage } from './defense-page';
import { ProposalPage } from './proposal-page';
import { SchedulePage } from './schedule-page';

describe('pages des dossiers et soutenances', () => {
  it.each([
    ['dossiers', FileListPage, {}],
    ['dossiers/abc', FilePage, { id: 'abc' }],
    ['soutenances', DefenseListPage, {}],
    ['soutenances/proposition', ProposalPage, {}],
    ['soutenances/programmer/abc', SchedulePage, { id: 'abc' }],
    ['soutenances/abc', DefensePage, { id: 'abc' }],
  ])('ouvre la page de « %s »', (path, component, params) => {
    const match = matchModulePage(pfeStagesModule, path.split('/'));
    expect(match?.page.component).toBe(component);
    expect(match?.params).toEqual(params);
  });
});
