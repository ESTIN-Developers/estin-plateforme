import { renderToStaticMarkup } from 'react-dom/server';
import { ApiClientError } from '@estin/shell-ui';
import { describe, expect, it, vi } from 'vitest';
import { extractFieldErrors } from '../lib/api-errors';
import { formatDate } from '../lib/format';
import { countQuotaSubjects, formatCapacity } from './labels';
import { SubjectForm, formValuesToPayload, subjectToFormValues } from './subject-form';
import type { Subject } from './types';

describe('formulaire et utilitaires sujets (US-04, US-05)', () => {
  it('convertit un sujet vers les valeurs de formulaire et inversement', () => {
    const payload = formValuesToPayload({
      title: '  Portail PFE  ',
      domain: '  Génie logiciel ',
      description: 'Description assez longue.',
      problem: 'Problématique assez longue.',
      objectives: 'Objectifs assez longs.',
      expectedResults: 'Résultats attendus longs.',
      technologiesText: 'React, TypeScript, , PostgreSQL',
      prerequisites: '  SQL  ',
      constraints: '   ',
      capacity: '2',
    });
    expect(payload).toMatchObject({
      title: 'Portail PFE',
      domain: 'Génie logiciel',
      technologies: ['React', 'TypeScript', 'PostgreSQL'],
      prerequisites: 'SQL',
      constraints: null,
      capacity: 2,
    });
    expect(subjectToFormValues(payload).technologiesText).toBe('React, TypeScript, PostgreSQL');
    expect(subjectToFormValues({ ...payload, capacity: null }).capacity).toBe('');
  });

  it('extrait les erreurs par champ et formate les dates en jj/mm/aaaa', () => {
    const error = new ApiClientError(422, {
      code: 'PFE_IRIS_VALIDATION_FAILED',
      message: 'Champs invalides.',
      detail: {
        fields: [
          { path: 'title', rule: 'MIN_LENGTH', message: 'Titre trop court.' },
          { path: 'comment', rule: 'REQUIRED', message: 'Motif requis.' },
        ],
      },
    });
    expect(extractFieldErrors(error)).toEqual({
      title: 'Titre trop court.',
      comment: 'Motif requis.',
    });
    expect(formatDate('2026-12-29T23:30:00.000Z')).toBe('30/12/2026');
    expect(formatCapacity(null)).toBe('Non renseignée');
    expect(formatCapacity(1)).toBe('1 étudiant');
    expect(formatCapacity(3)).toBe('3 étudiants');
  });

  it('compte uniquement les statuts du quota (submitted, in_review, to_revise, validated)', () => {
    const base = {
      id: '1',
      title: 'Sujet',
      description: 'desc',
      problem: 'prob',
      objectives: 'obj',
      expectedResults: 'res',
      technologies: [],
      domain: 'IA',
      prerequisites: null,
      constraints: null,
      capacity: null,
      supervisorId: 'ens-0009',
      academicYearId: 'au-2026-2027',
      createdAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-20T10:00:00.000Z',
    } satisfies Omit<Subject, 'status'>;

    const subjects: Subject[] = [
      { ...base, id: '1', status: 'draft' },
      { ...base, id: '2', status: 'submitted' },
      { ...base, id: '3', status: 'in_review' },
      { ...base, id: '4', status: 'to_revise' },
      { ...base, id: '5', status: 'validated' },
      { ...base, id: '6', status: 'rejected' },
      { ...base, id: '7', status: 'closed' },
    ];
    expect(countQuotaSubjects(subjects)).toBe(4);
  });

  it('affiche le bandeau de retour administratif et les erreurs de champ', () => {
    const html = renderToStaticMarkup(
      <SubjectForm
        adminFeedback={{
          comment: 'Préciser la source des données fictives.',
          actorId: 'adm-0001',
          createdAt: '2026-12-25T09:00:00.000Z',
        }}
        formError="Vérifiez les champs indiqués."
        fieldErrors={{ title: 'Titre trop court.', capacity: 'Capacité invalide.' }}
        onSaveDraft={vi.fn()}
        onSubmitSubject={vi.fn()}
      />,
    );
    expect(html).toContain('Observations de l’administration');
    expect(html).toContain('Préciser la source des données fictives.');
    expect(html).toContain('Vérifiez les champs indiqués.');
    expect(html).toContain('Titre trop court.');
    expect(html).toContain('Capacité invalide.');
    expect(html).toContain('Enregistrer en brouillon');
    expect(html).toContain('Soumettre à l&#x27;administration');
  });
});
