import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SubjectDecisionPanel } from './subject-decision-panel';
import { SubjectDetailView } from './subject-detail-page';
import { SubjectHistory } from './subject-history';
import type { Subject, SubjectEvent } from './types';

const SAMPLE_SUBJECT: Subject = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Assistant numérique pour la bibliothèque',
  description: 'Concevoir un assistant web pour retrouver les ressources de la bibliothèque.',
  problem: 'Comment faciliter la recherche sans connaître le titre exact ?',
  objectives: 'Indexer les notices et évaluer la pertinence.',
  expectedResults: 'Un prototype fonctionnel et un rapport.',
  technologies: ['TypeScript', 'React', 'PostgreSQL'],
  domain: 'Génie logiciel',
  prerequisites: 'Développement web et SQL.',
  constraints: 'Données fictives uniquement.',
  capacity: 2,
  status: 'submitted',
  supervisorId: 'ens-0009',
  academicYearId: 'au-2026-2027',
  activeAssignmentsCount: 1,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-21T10:00:00.000Z',
};

const SAMPLE_HISTORY: SubjectEvent[] = [
  {
    id: 'e1',
    subjectId: SAMPLE_SUBJECT.id,
    fromStatus: null,
    toStatus: 'draft',
    actorId: 'ens-0009',
    comment: null,
    createdAt: '2026-12-20T10:00:00.000Z',
  },
  {
    id: 'e2',
    subjectId: SAMPLE_SUBJECT.id,
    fromStatus: 'submitted',
    toStatus: 'to_revise',
    actorId: 'adm-0001',
    comment: 'Préciser les métriques d’évaluation.',
    createdAt: '2026-12-21T11:30:00.000Z',
  },
];

describe('détail, décisions et historique d’un sujet (US-06..10)', () => {
  it('affiche la frise d’historique avec statuts traduits et observations', () => {
    const html = renderToStaticMarkup(<SubjectHistory events={SAMPLE_HISTORY} />);
    expect(html).toContain('Création (Brouillon)');
    expect(html).toContain('Soumis → À modifier');
    expect(html).toContain('adm-0001');
    expect(html).toContain('Préciser les métriques d’évaluation.');
    expect(html).toContain('21/12/2026');
  });

  it('adapte le panneau de décision administrateur au statut du sujet', () => {
    const submitted = renderToStaticMarkup(
      <SubjectDecisionPanel status="submitted" onAction={vi.fn()} />,
    );
    expect(submitted).toContain('Passer en cours d&#x27;examen');
    expect(submitted).toContain('Valider');
    expect(submitted).toContain('Demander des modifications');
    expect(submitted).toContain('Refuser');

    const validated = renderToStaticMarkup(
      <SubjectDecisionPanel status="validated" onAction={vi.fn()} />,
    );
    expect(validated).toContain('Clôturer le sujet');
    expect(validated).not.toContain('Refuser');

    const closed = renderToStaticMarkup(
      <SubjectDecisionPanel status="closed" onAction={vi.fn()} />,
    );
    expect(closed).toContain('Aucune action administrative disponible');
  });

  it('affiche la fiche selon le rôle (étudiant lecture seule, enseignant propriétaire, admin)', () => {
    const studentHtml = renderToStaticMarkup(
      <SubjectDetailView
        subject={{ ...SAMPLE_SUBJECT, status: 'validated' }}
        history={null}
        viewer={{ role: 'student', isOwner: false }}
        onStudentApply={vi.fn()}
      />,
    );
    expect(studentHtml).toContain('Candidater à ce sujet');
    expect(studentHtml).not.toContain('Historique des décisions');
    expect(studentHtml).not.toContain('Modifier le sujet');

    const ownerHtml = renderToStaticMarkup(
      <SubjectDetailView
        subject={{ ...SAMPLE_SUBJECT, status: 'to_revise' }}
        history={SAMPLE_HISTORY}
        viewer={{ role: 'teacher', isOwner: true }}
        onTeacherSubmit={vi.fn()}
      />,
    );
    expect(ownerHtml).toContain('Modifier le sujet');
    expect(ownerHtml).toContain('Soumettre');
    expect(ownerHtml).toContain('Historique des décisions');

    const adminHtml = renderToStaticMarkup(
      <SubjectDetailView
        subject={SAMPLE_SUBJECT}
        history={SAMPLE_HISTORY}
        viewer={{ role: 'admin', isOwner: false }}
        onAdminAction={vi.fn()}
      />,
    );
    expect(adminHtml).toContain('Décision administrative');
    expect(adminHtml).toContain('Historique des décisions');
    expect(adminHtml).toContain('1');
  });
});
