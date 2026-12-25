import { matchModulePage } from '@estin/shell-ui';
import { describe, expect, it } from 'vitest';
import { pfeStagesModule } from '../index';
import { AgreementPage } from './agreement-page';
import { EditInternshipPage } from './edit-internship-page';
import { InternshipListPage } from './internship-list-page';
import { InternshipPage } from './internship-page';
import { NewInternshipPage } from './new-internship-page';

describe('pages des stages', () => {
  it.each([
    ['stages', InternshipListPage, {}],
    ['stages/nouveau', NewInternshipPage, {}],
    ['stages/abc', InternshipPage, { id: 'abc' }],
    ['stages/abc/modifier', EditInternshipPage, { id: 'abc' }],
    ['stages/abc/convention', AgreementPage, { id: 'abc' }],
  ])('ouvre la page de « %s »', (path, component, params) => {
    const match = matchModulePage(pfeStagesModule, path.split('/'));
    expect(match?.page.component).toBe(component);
    expect(match?.params).toEqual(params);
  });
});
