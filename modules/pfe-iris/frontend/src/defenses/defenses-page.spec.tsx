import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DefenseDetailView } from './defense-detail-page';
import { DefensesListView } from './defenses-page';
import { isJuryPresident } from './labels';
import { PlanningSectionsView } from './planning-page';
import type { Defense, DefenseReportVersion } from './types';

const SAMPLE_DEFENSE: Defense = {
  id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  assignmentId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  roomId: 'sal-c101',
  startsAt: '2027-06-15T09:00:00.000Z',
  endsAt: '2027-06-15T10:00:00.000Z',
  status: 'scheduled',
  jury: [
    { teacherId: 'ens-0001', isPresident: true },
    { teacherId: 'ens-0009', isPresident: false },
    { teacherId: 'ens-0010', isPresident: false },
  ],
  cancelledReason: null,
  archivedAt: null,
  createdAt: '2027-06-01T10:00:00.000Z',
  updatedAt: '2027-06-01T10:00:00.000Z',
};

const SAMPLE_REPORT: DefenseReportVersion = {
  id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
  defenseId: SAMPLE_DEFENSE.id,
  version: 1,
  fileName: 'pv-soutenance.pdf',
  sizeBytes: 4096,
  sha256: 'abc',
  uploadedBy: 'ens-0001',
  createdAt: '2027-06-15T11:00:00.000Z',
};

describe('planification et soutenances (US-31..39)', () => {
  it('identifie le président du jury', () => {
    expect(isJuryPresident(SAMPLE_DEFENSE, 'ens-0001')).toBe(true);
    expect(isJuryPresident(SAMPLE_DEFENSE, 'ens-0009')).toBe(false);
  });

  it('affiche les sections de planification admin', () => {
    const html = renderToStaticMarkup(
      <PlanningSectionsView
        slots={[
          {
            id: 's1',
            label: 'Matinée 1',
            startsAt: '2027-06-15T08:00:00.000Z',
            endsAt: '2027-06-15T09:00:00.000Z',
            active: true,
            createdAt: '2027-06-01T10:00:00.000Z',
            updatedAt: '2027-06-01T10:00:00.000Z',
          },
        ]}
        eligibilities={[{ teacherId: 'ens-0001', eligible: true }]}
        unavailabilities={[]}
        onToggleEligibility={vi.fn()}
      />,
    );
    expect(html).toContain('Matinée 1');
    expect(html).toContain('Éligible');
    expect(html).toContain('Désactiver');
  });

  it('affiche la liste des soutenances et les dossiers prêts à programmer', () => {
    const html = renderToStaticMarkup(
      <DefensesListView
        defenses={[SAMPLE_DEFENSE]}
        schedulableDossiers={[
          {
            assignmentId: 'a-ready',
            studentId: 'etu-0084',
            subjectId: 'sub-1',
            supervisorId: 'ens-0009',
            complete: true,
            documents: [],
            defenseId: null,
          },
        ]}
        isAdminView={true}
        emptyFiltered={false}
        onReset={vi.fn()}
      />,
    );
    expect(html).toContain('sal-c101');
    expect(html).toContain('ens-0001 (P)');
    expect(html).toContain('Programmer la soutenance');
  });

  it('affiche le détail de soutenance et réserve la section rapport au président/admin', () => {
    const adminHtml = renderToStaticMarkup(
      <DefenseDetailView
        defense={{ ...SAMPLE_DEFENSE, status: 'report_submitted' }}
        reports={[SAMPLE_REPORT]}
        canManage={true}
        canSeeReports={true}
        onArchive={vi.fn()}
      />,
    );
    expect(adminHtml).toContain('pv-soutenance.pdf');
    expect(adminHtml).toContain('Archiver la soutenance');

    const studentHtml = renderToStaticMarkup(
      <DefenseDetailView
        defense={SAMPLE_DEFENSE}
        reports={null}
        canManage={false}
        canSeeReports={false}
      />,
    );
    expect(studentHtml).toContain('sal-c101');
    expect(studentHtml).not.toContain('Rapport de soutenance');
  });
});
