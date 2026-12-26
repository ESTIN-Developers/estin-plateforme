import { ApiException } from '@estin/shell-nest';
import type { ValidationDetail } from '@estin/shell-errors';
import { describe, expect, it } from 'vitest';
import {
  SUBJECT_STATUSES,
  canTransition,
  draftErrors,
  readContent,
  readDecision,
  submissionErrors,
} from './subject-rules.js';

const draft = {
  title: 'Plateforme de gestion des PFE',
  description: 'Une plateforme web qui couvre tout le cycle de vie des PFE.',
};
const complete = {
  ...draft,
  problem: 'Le suivi se fait sur papier.',
  objectives: 'Centraliser les propositions.',
  technologies: ['NestJS'],
  domain: 'software',
  specialties: ['ai_data_science'],
};

const rules = (errors: { path: string; rule: string }[]) =>
  Object.fromEntries(errors.map(({ path, rule }) => [path, rule]));

/** Champs refusés par une lecture qui lève VALIDATION_FAILED. */
function refused(read: () => unknown): Record<string, string> {
  try {
    read();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiException);
    expect((error as ApiException).getStatus()).toBe(422);
    return rules(((error as ApiException).body.detail as ValidationDetail).fields);
  }
  throw new Error('la lecture aurait dû échouer');
}

describe('cycle de vie', () => {
  const allowed = [
    'draft → submitted',
    'submitted → in_review',
    'submitted → approved',
    'submitted → rejected',
    'submitted → changes_requested',
    'in_review → approved',
    'in_review → rejected',
    'in_review → changes_requested',
    'changes_requested → submitted',
    'approved → closed',
    'closed → approved',
  ];

  it('n’autorise que les transitions prévues', () => {
    const found = SUBJECT_STATUSES.flatMap((from) =>
      SUBJECT_STATUSES.filter((to) => canTransition(from, to)).map((to) => `${from} → ${to}`),
    );
    expect(found.sort()).toEqual([...allowed].sort());
  });
});

describe('contenu', () => {
  it('est normalisé : espaces, doublons, ordre des spécialités, une place par défaut', () => {
    const content = readContent({
      ...draft,
      title: '  Plateforme de gestion des PFE  ',
      technologies: ['NestJS', ' nestjs ', '', 'Next.js'],
      specialties: ['smart_connected_systems', 'ai_data_science', 'smart_connected_systems'],
    });
    expect(content.title).toBe('Plateforme de gestion des PFE');
    expect(content.technologies).toEqual(['NestJS', 'Next.js']);
    expect(content.specialties).toEqual(['ai_data_science', 'smart_connected_systems']);
    expect(content.capacity).toBe(1);
    expect(content.domain).toBeNull();
  });

  it.each([
    ['un type incorrect', { ...draft, title: 12 }, { title: 'TYPE' }],
    ['une liste mal typée', { ...draft, technologies: 'NestJS' }, { technologies: 'TYPE' }],
    ['un nombre non entier', { ...draft, capacity: 1.5 }, { capacity: 'TYPE' }],
    ['un champ inconnu', { ...draft, status: 'approved' }, { status: 'NOT_ALLOWED' }],
    ['un corps absent', undefined, { '': 'TYPE' }],
    ['une liste à la place d’un objet', [], { '': 'TYPE' }],
  ])('refuse %s', (_name, body, expected) => {
    expect(refused(() => readContent(body))).toEqual(expected);
  });

  it.each([
    ['un brouillon incomplet est accepté', draft, {}],
    ['titre absent', { ...draft, title: ' ' }, { title: 'REQUIRED' }],
    ['titre court', { ...draft, title: 'PFE' }, { title: 'MIN_LENGTH' }],
    ['titre long', { ...draft, title: 'a'.repeat(201) }, { title: 'MAX_LENGTH' }],
    ['longueur en caractères, pas en unités UTF-16', { ...draft, title: '😀'.repeat(200) }, {}],
    ['problématique longue', { ...draft, problem: 'a'.repeat(3001) }, { problem: 'MAX_LENGTH' }],
    [
      'trop de technologies',
      { ...draft, technologies: Array.from({ length: 11 }, (_, i) => `t${i}`) },
      { technologies: 'MAXIMUM' },
    ],
    [
      'technologie trop longue',
      { ...draft, technologies: ['a'.repeat(41)] },
      { technologies: 'MAX_LENGTH' },
    ],
    ['domaine inconnu', { ...draft, domain: 'cuisine' }, { domain: 'NOT_ALLOWED' }],
    ['spécialité inconnue', { ...draft, specialties: ['master'] }, { specialties: 'NOT_ALLOWED' }],
    ['aucune place', { ...draft, capacity: 0 }, { capacity: 'MINIMUM' }],
    ['trop de places', { ...draft, capacity: 4 }, { capacity: 'MAXIMUM' }],
  ])('brouillon : %s', (_name, body, expected) => {
    expect(rules(draftErrors(readContent(body)))).toEqual(expected);
  });

  it('la soumission exige une fiche complète', () => {
    expect(submissionErrors(readContent(complete))).toEqual([]);
    expect(rules(submissionErrors(readContent(draft)))).toEqual({
      problem: 'REQUIRED',
      objectives: 'REQUIRED',
      domain: 'REQUIRED',
      technologies: 'REQUIRED',
      specialties: 'REQUIRED',
    });
  });
});

describe('décision', () => {
  it('valider n’exige pas de motif', () => {
    expect(readDecision({ decision: 'approval' })).toEqual({ decision: 'approval', reason: null });
  });

  it.each([
    ['refuser sans motif', { decision: 'rejection', reason: '   ' }, { reason: 'REQUIRED' }],
    ['renvoyer sans motif', { decision: 'change_request' }, { reason: 'REQUIRED' }],
    ['un motif trop court', { decision: 'rejection', reason: 'non' }, { reason: 'MIN_LENGTH' }],
    [
      'un motif trop long',
      { decision: 'rejection', reason: 'a'.repeat(2001) },
      { reason: 'MAX_LENGTH' },
    ],
    ['une décision inconnue', { decision: 'toString' }, { decision: 'NOT_ALLOWED' }],
  ])('refuse %s', (_name, body, expected) => {
    expect(refused(() => readDecision(body))).toEqual(expected);
  });
});
