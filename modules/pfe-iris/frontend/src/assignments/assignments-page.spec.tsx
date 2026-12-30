import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { formatAvailability } from '../subjects/labels';
import type { Subject } from '../subjects/types';
import {
  AdminAssignmentsView,
  StudentAssignmentsView,
  TeacherAssignmentsView,
} from './assignments-page';
import type { Assignment } from './types';

const SUBJECT_ONE: Subject = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Assistant numérique bibliothèque',
  description: 'Description valide suffisamment longue.',
  problem: 'Problématique valide suffisamment longue.',
  objectives: 'Objectifs valides suffisamment longs.',
  expectedResults: 'Résultats valides suffisamment longs.',
  technologies: ['React'],
  domain: 'Génie logiciel',
  prerequisites: null,
  constraints: null,
  capacity: 2,
  status: 'validated',
  supervisorId: 'ens-0009',
  academicYearId: 'au-2026-2027',
  activeAssignmentsCount: 1,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

const SAMPLE_ASSIGNMENT: Assignment = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  subjectId: SUBJECT_ONE.id,
  studentId: 'etu-0083',
  supervisorId: 'ens-0009',
  academicYearId: 'au-2026-2027',
  status: 'active',
  cancelledReason: null,
  createdAt: '2026-12-23T10:00:00.000Z',
  updatedAt: '2026-12-23T10:00:00.000Z',
};

const SUBJECTS_BY_ID = { [SUBJECT_ONE.id]: SUBJECT_ONE };

describe('affectations et disponibilité (US-19..21)', () => {
  it('formate les places restantes sans inventer de limite si capacité absente', () => {
    expect(formatAvailability(null, 3)).toBe('Capacité non renseignée');
    expect(formatAvailability(2, 0)).toBe('2 places restantes sur 2');
    expect(formatAvailability(2, 1)).toBe('1 place restante sur 2');
    expect(formatAvailability(2, 2)).toBe('Complet (2 / 2)');
  });

  it('affiche la vue enseignant avec Affecter, places restantes et blocage si déjà affecté/complet', () => {
    const fullSubject: Subject = {
      ...SUBJECT_ONE,
      id: 's-full',
      capacity: 1,
      activeAssignmentsCount: 1,
    };
    const html = renderToStaticMarkup(
      <TeacherAssignmentsView
        assignments={[SAMPLE_ASSIGNMENT]}
        acceptedApplications={[
          {
            id: 'app-ok',
            subjectId: SUBJECT_ONE.id,
            studentId: 'etu-0084',
            motivation: 'Motivation valide.',
            status: 'accepted',
            decidedBy: 'ens-0009',
            decidedAt: '2026-12-22T10:00:00.000Z',
            createdAt: '2026-12-22T09:00:00.000Z',
            updatedAt: '2026-12-22T10:00:00.000Z',
          },
          {
            id: 'app-full',
            subjectId: fullSubject.id,
            studentId: 'etu-0085',
            motivation: 'Motivation valide.',
            status: 'accepted',
            decidedBy: 'ens-0009',
            decidedAt: '2026-12-22T10:00:00.000Z',
            createdAt: '2026-12-22T09:00:00.000Z',
            updatedAt: '2026-12-22T10:00:00.000Z',
          },
          {
            id: 'app-already',
            subjectId: SUBJECT_ONE.id,
            studentId: 'etu-0083',
            motivation: 'Motivation valide.',
            status: 'accepted',
            decidedBy: 'ens-0009',
            decidedAt: '2026-12-22T10:00:00.000Z',
            createdAt: '2026-12-22T09:00:00.000Z',
            updatedAt: '2026-12-22T10:00:00.000Z',
          },
        ]}
        subjectsById={{ ...SUBJECTS_BY_ID, [fullSubject.id]: fullSubject }}
        onAssign={vi.fn()}
      />,
    );
    expect(html).toContain('etu-0084');
    expect(html).toContain('1 place restante sur 2');
    expect(html).toContain('Affecter');
    expect(html).toContain('Capacité atteinte');
    expect(html).toContain('Déjà affecté');
  });

  it('affiche la vue administration avec Annuler uniquement sur active et la vue étudiant', () => {
    const adminHtml = renderToStaticMarkup(
      <AdminAssignmentsView
        assignments={[
          SAMPLE_ASSIGNMENT,
          { ...SAMPLE_ASSIGNMENT, id: 'c2', status: 'cancelled', cancelledReason: 'Réorientation' },
        ]}
        subjectsById={SUBJECTS_BY_ID}
        emptyFiltered={false}
        onReset={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(adminHtml).toContain('Annuler');
    expect(adminHtml).toContain('Réorientation');
    expect(adminHtml).toContain('Annulée');

    const studentEmpty = renderToStaticMarkup(
      <StudentAssignmentsView assignments={[]} subjectsById={SUBJECTS_BY_ID} />,
    );
    expect(studentEmpty).toContain('Aucune affectation confirmée');
    expect(studentEmpty).toContain('Voir mes candidatures');
  });
});
