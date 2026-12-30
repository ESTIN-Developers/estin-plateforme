import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HelpPage } from '../pages/help-page';
import { DashboardView, NotificationsPanelView } from '../pages/home-page';
import { ExportBar } from './export-bar';
import { StudentSummaryView } from './student-summary-page';

describe('suivi, tableau de bord, notifications et exports (Phase 6)', () => {
  it('affiche les indicateurs du tableau de bord et les actions à traiter', () => {
    const html = renderToStaticMarkup(
      <DashboardView
        dashboard={{
          role: 'administration',
          academicYearId: 'au-2026-2027',
          metrics: {
            subjectsTotal: 12,
            subjectsPendingReview: 3,
            activeAssignments: 7,
          },
          todo: [{ label: 'Sujets à examiner', count: 3, link: '/pfe-iris/sujets' }],
        }}
      />,
    );
    expect(html).toContain('au-2026-2027');
    expect(html).toContain('Sujets total');
    expect(html).toContain('12');
    expect(html).toContain('Sujets à examiner');
    expect(html).toContain('/pfe-iris/sujets');
  });

  it('affiche les notifications non lues avec action Marquer comme lue et l’état vide', () => {
    const filled = renderToStaticMarkup(
      <NotificationsPanelView
        notifications={[
          {
            id: 'notif-1',
            type: 'defense.scheduled',
            message: 'Votre soutenance est programmée.',
            link: '/pfe-iris/soutenances/def-1',
            readAt: null,
            createdAt: '2026-12-30T10:00:00.000Z',
          },
        ]}
        unreadOnly={false}
        onToggleUnread={vi.fn()}
        onMarkRead={vi.fn()}
      />,
    );
    expect(filled).toContain('Nouvelle');
    expect(filled).toContain('Marquer comme lue');
    expect(filled).toContain('Votre soutenance est programmée.');

    const empty = renderToStaticMarkup(
      <NotificationsPanelView notifications={[]} unreadOnly={true} onToggleUnread={vi.fn()} />,
    );
    expect(empty).toContain('Aucune notification non lue');
  });

  it('affiche les anomalies US-23 et l’état cohérent sur la synthèse étudiant', () => {
    const withAnomalies = renderToStaticMarkup(
      <StudentSummaryView
        summary={{
          studentId: 'etu-0083',
          applications: [],
          assignment: null,
          anomalies: [
            {
              code: 'INACTIVE_STUDENT',
              message: 'Le statut de l’étudiant dans le référentiel est « withdrawn ».',
            },
          ],
        }}
      />,
    );
    expect(withAnomalies).toContain('Étudiant inactif');
    expect(withAnomalies).toContain('Aucune affectation active');

    const clean = renderToStaticMarkup(
      <StudentSummaryView
        summary={{
          studentId: 'etu-0084',
          applications: [],
          assignment: null,
          anomalies: [],
        }}
      />,
    );
    expect(clean).toContain('Aucune anomalie');
  });

  it('affiche les boutons d’export XLSX/PDF et la page d’aide', () => {
    const bar = renderToStaticMarkup(<ExportBar reportType="assignments" />);
    expect(bar).toContain('Exporter XLSX');
    expect(bar).toContain('Exporter PDF');

    const help = renderToStaticMarkup(<HelpPage />);
    expect(help).toContain('Aide — PFE IRIS');
    expect(help).toContain('Président du jury');
  });
});
