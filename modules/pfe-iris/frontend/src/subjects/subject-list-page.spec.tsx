import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AdminSubjectsView, StudentSubjectsView, TeacherSubjectsView } from './subject-list-page';
import type { Subject } from './types';

function makeSubject(overrides: Partial<Subject> = {}): Subject {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'Assistant numérique pour la bibliothèque',
    description: 'Concevoir un assistant web pour retrouver les ressources de la bibliothèque.',
    problem: 'Comment faciliter la recherche sans connaître le titre exact ?',
    objectives: 'Indexer les notices et évaluer la pertinence.',
    expectedResults: 'Un prototype fonctionnel et un rapport.',
    technologies: ['TypeScript', 'React'],
    domain: 'Génie logiciel',
    prerequisites: 'Web et bases de données.',
    constraints: null,
    capacity: 2,
    status: 'validated',
    supervisorId: 'ens-0009',
    academicYearId: 'au-2026-2027',
    activeAssignmentsCount: 0,
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-21T10:00:00.000Z',
    ...overrides,
  };
}

describe('vues de liste des sujets (US-04..06)', () => {
  it('affiche le catalogue étudiant sous forme de cartes et gère l’état vide', () => {
    const html = renderToStaticMarkup(
      <StudentSubjectsView subjects={[makeSubject()]} emptyFiltered={false} onReset={vi.fn()} />,
    );
    expect(html).toContain('Assistant numérique pour la bibliothèque');
    expect(html).toContain('Génie logiciel');
    expect(html).toContain('TypeScript');
    expect(html).toContain('2 places restantes sur 2');

    const empty = renderToStaticMarkup(
      <StudentSubjectsView subjects={[]} emptyFiltered={true} onReset={vi.fn()} />,
    );
    expect(empty).toContain('Aucun sujet ne correspond à votre recherche');
    expect(empty).toContain('Réinitialiser les filtres');
  });

  it('affiche le quota enseignant, l’avertissement < 2 et l’alerte to_revise', () => {
    const subject = makeSubject({ status: 'to_revise', capacity: null });
    const html = renderToStaticMarkup(
      <TeacherSubjectsView
        subjects={[subject]}
        allOwnSubjects={[subject]}
        emptyFiltered={false}
        onReset={vi.fn()}
      />,
    );
    expect(html).toContain('1 / 3');
    expect(html).toContain('Objectif de propositions');
    expect(html).toContain('Corrections demandées');
    expect(html).toContain('Non renseignée');
    expect(html).toContain('/modifier');

    const validated = makeSubject({ status: 'validated' });
    const noEdit = renderToStaticMarkup(
      <TeacherSubjectsView
        subjects={[validated]}
        allOwnSubjects={[validated, makeSubject({ id: '2', status: 'submitted' })]}
        emptyFiltered={false}
        onReset={vi.fn()}
      />,
    );
    expect(noEdit).toContain('2 / 3');
    expect(noEdit).not.toContain('Objectif de propositions');
    expect(noEdit).not.toContain('/modifier');
  });

  it('affiche la file de validation administrateur avec compteurs et lien Consulter', () => {
    const html = renderToStaticMarkup(
      <AdminSubjectsView
        subjects={[
          makeSubject({ id: 'a', status: 'submitted' }),
          makeSubject({ id: 'b', status: 'validated' }),
        ]}
        total={2}
        emptyFiltered={false}
        onReset={vi.fn()}
      />,
    );
    expect(html).toContain('File de validation des sujets');
    expect(html).toContain('ens-0009');
    expect(html).toContain('Consulter');
    expect(html).toContain('20/12/2026');
  });
});
