import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ApplyDialog } from './apply-dialog';
import {
  AdminApplicationsView,
  StudentApplicationsView,
  TeacherApplicationsView,
} from './applications-page';
import { countActiveApplications } from './labels';
import type { Application } from './types';

function makeApplication(overrides: Partial<Application> = {}): Application {
  return {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    subjectId: '11111111-1111-4111-8111-111111111111',
    studentId: 'etu-0083',
    motivation: 'Je souhaite approfondir le développement web et les API REST.',
    status: 'pending',
    decidedBy: null,
    decidedAt: null,
    createdAt: '2026-12-22T10:00:00.000Z',
    updatedAt: '2026-12-22T10:00:00.000Z',
    ...overrides,
  };
}

const TITLES = { '11111111-1111-4111-8111-111111111111': 'Assistant numérique bibliothèque' };

describe('candidatures et dialogue de candidature (US-14..18)', () => {
  it('compte uniquement les candidatures actives (pending + accepted)', () => {
    expect(
      countActiveApplications([
        makeApplication({ id: '1', status: 'pending' }),
        makeApplication({ id: '2', status: 'accepted' }),
        makeApplication({ id: '3', status: 'rejected' }),
        makeApplication({ id: '4', status: 'withdrawn' }),
      ]),
    ).toBe(2);
  });

  it('affiche la vue étudiant avec quota, bouton Retirer uniquement sur pending et état vide', () => {
    const html = renderToStaticMarkup(
      <StudentApplicationsView
        applications={[
          makeApplication({ id: '1', status: 'pending' }),
          makeApplication({ id: '2', status: 'accepted' }),
        ]}
        allOwnApplications={[
          makeApplication({ id: '1', status: 'pending' }),
          makeApplication({ id: '2', status: 'accepted' }),
          makeApplication({ id: '3', status: 'withdrawn' }),
        ]}
        subjectTitles={TITLES}
        emptyFiltered={false}
        onReset={vi.fn()}
        onWithdraw={vi.fn()}
      />,
    );
    expect(html).toContain('2 / 3');
    expect(html).toContain('Assistant numérique bibliothèque');
    expect(html).toContain('Retirer');
    expect(html).toContain('Acceptée');

    const empty = renderToStaticMarkup(
      <StudentApplicationsView
        applications={[]}
        allOwnApplications={[]}
        subjectTitles={TITLES}
        emptyFiltered={false}
        onReset={vi.fn()}
      />,
    );
    expect(empty).toContain('Aucune candidature déposée');
    expect(empty).toContain('Explorer le catalogue');
  });

  it('affiche la vue enseignant avec Accepter/Refuser sur pending et la vue admin', () => {
    const teacherHtml = renderToStaticMarkup(
      <TeacherApplicationsView
        applications={[makeApplication()]}
        subjectTitles={TITLES}
        emptyFiltered={false}
        onReset={vi.fn()}
        onDecide={vi.fn()}
      />,
    );
    expect(teacherHtml).toContain('etu-0083');
    expect(teacherHtml).toContain('Accepter');
    expect(teacherHtml).toContain('Refuser');

    const adminHtml = renderToStaticMarkup(
      <AdminApplicationsView
        applications={[makeApplication({ status: 'accepted' })]}
        subjectTitles={TITLES}
        emptyFiltered={false}
        onReset={vi.fn()}
      />,
    );
    expect(adminHtml).toContain('Toutes les candidatures');
    expect(adminHtml).not.toContain('Accepter');
  });

  it('affiche le dialogue de candidature avec les erreurs de champ', () => {
    const html = renderToStaticMarkup(
      <ApplyDialog
        open={true}
        subjectTitle="Assistant numérique bibliothèque"
        error="Quota atteint."
        fieldErrors={{ motivation: 'Motivation trop courte.' }}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(html).toContain('Candidater à ce sujet');
    expect(html).toContain('Quota atteint.');
    expect(html).toContain('Motivation trop courte.');
    expect(html).toContain('Confirmer ma candidature');
  });
});
