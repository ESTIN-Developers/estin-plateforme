import { describe, expect, it } from 'vitest';
import { ApiException } from '@estin/shell-nest';
import {
  parseSubjectClosure,
  parseSubjectDecision,
  parseSubjectListQuery,
  parseSubjectWrite,
} from './subjects.types.js';

const VALID_BODY = {
  title: 'Assistant intelligent de bibliothèque',
  description: 'Concevoir un outil web pour rechercher les ressources pédagogiques.',
  problem: 'Comment faciliter la recherche sans connaître le titre exact ?',
  objectives: 'Indexer les notices et évaluer la pertinence de recherche.',
  expectedResults: 'Un prototype fonctionnel accompagné d’un rapport d’évaluation.',
  technologies: ['TypeScript', 'React', 'react', ' PostgreSQL '],
  domain: 'Génie logiciel',
  prerequisites: '  SQL et développement web  ',
  constraints: '   ',
  capacity: 2,
};

function catchApiError(fn: () => unknown): ApiException {
  try {
    fn();
  } catch (error) {
    if (error instanceof ApiException) return error;
    throw error;
  }
  throw new Error('ApiException attendue.');
}

describe('validation des sujets', () => {
  it('normalise un corps valide et dédoublonne les technologies', () => {
    const parsed = parseSubjectWrite(VALID_BODY);
    expect(parsed.technologies).toEqual(['TypeScript', 'React', 'PostgreSQL']);
    expect(parsed.prerequisites).toBe('SQL et développement web');
    expect(parsed.constraints).toBeNull();
    expect(parsed.capacity).toBe(2);
  });

  it('accepte une capacité null ou omise', () => {
    expect(parseSubjectWrite({ ...VALID_BODY, capacity: null }).capacity).toBeNull();
    const { capacity: _omitted, ...withoutCapacity } = VALID_BODY;
    void _omitted;
    expect(parseSubjectWrite(withoutCapacity).capacity).toBeNull();
  });

  it('renvoie les erreurs détaillées par champ pour un corps invalide', () => {
    const error = catchApiError(() =>
      parseSubjectWrite({
        title: 'Ab',
        description: 'court',
        problem: '',
        objectives: 42,
        expectedResults: 'valide suffisamment long',
        domain: 'I',
        technologies: ['ok', 'x'.repeat(61)],
        capacity: 4,
      }),
    );
    expect(error.getStatus()).toBe(422);
    const body = error.getResponse() as {
      code: string;
      detail: { fields: Array<{ path: string; rule: string }> };
    };
    expect(body.code).toBe('PFE_IRIS_VALIDATION_FAILED');
    expect(body.detail.fields.map((f) => f.path)).toEqual(
      expect.arrayContaining([
        'title',
        'description',
        'problem',
        'objectives',
        'domain',
        'technologies[1]',
        'capacity',
      ]),
    );
  });

  it('valide les paramètres de liste et rejette un statut inconnu', () => {
    expect(parseSubjectListQuery({})).toEqual({
      page: 1,
      pageSize: 20,
      status: undefined,
      academicYearId: undefined,
      supervisorId: undefined,
      domain: undefined,
      q: undefined,
    });

    const parsed = parseSubjectListQuery({
      page: '2',
      pageSize: '10',
      status: 'validated',
      q: '  React  ',
    });
    expect(parsed).toMatchObject({ page: 2, pageSize: 10, status: 'validated', q: 'React' });

    const error = catchApiError(() =>
      parseSubjectListQuery({ page: '0', pageSize: '101', status: 'inconnu' }),
    );
    expect(error.getStatus()).toBe(422);
  });

  it('valide les décisions administratives et exige un commentaire pour to_revise/rejected', () => {
    expect(parseSubjectDecision({ decision: 'validated' })).toEqual({
      decision: 'validated',
      comment: null,
    });
    expect(
      parseSubjectDecision({ decision: 'to_revise', comment: '  Préciser les données  ' }),
    ).toEqual({ decision: 'to_revise', comment: 'Préciser les données' });

    for (const decision of ['to_revise', 'rejected'] as const) {
      const error = catchApiError(() => parseSubjectDecision({ decision, comment: '   ' }));
      expect(error.getStatus()).toBe(422);
      const body = error.getResponse() as { detail: { fields: Array<{ path: string }> } };
      expect(body.detail.fields[0]?.path).toBe('comment');
    }

    const bad = catchApiError(() => parseSubjectDecision({ decision: 'closed' }));
    expect(bad.getStatus()).toBe(422);
  });

  it('valide la clôture avec ou sans commentaire', () => {
    expect(parseSubjectClosure(undefined)).toEqual({ comment: null });
    expect(parseSubjectClosure({})).toEqual({ comment: null });
    expect(parseSubjectClosure({ comment: '  Fin de campagne  ' })).toEqual({
      comment: 'Fin de campagne',
    });

    const tooLong = catchApiError(() => parseSubjectClosure({ comment: 'x'.repeat(1001) }));
    expect(tooLong.getStatus()).toBe(422);
  });
});
