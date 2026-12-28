import { describe, expect, it } from 'vitest';
import { campaignPhases } from '../campaigns/campaigns.service.js';
import { ENROLMENT_UNVERIFIED, NOT_FINAL_YEAR } from '../common/enrolment.js';
import { PFE_ERRORS } from '../common/pfe-errors.js';
import { normalizeText } from '../common/text.js';
import type { Campagne } from '../generated/prisma/client.js';
import { searchText, studentBlockers, titleSimilarity } from './subjects.service.js';

/** Règles pures des sujets (sans base) ; repris de code:apps/api/src/modules/sujet/sujet.service.spec.ts. */

describe('similarité des titres', () => {
  it('rapproche deux titres qui partagent leurs mots importants', () => {
    expect(
      titleSimilarity(
        "Détection d'anomalies dans les transactions bancaires",
        'Detection des anomalies de transactions par apprentissage',
      ),
    ).toBeGreaterThanOrEqual(0.4);
  });

  it('ignore les mots courts et sépare les sujets différents', () => {
    expect(
      titleSimilarity('Application mobile de covoiturage', 'Supervision des files de messages'),
    ).toBe(0);
    expect(titleSimilarity('', 'Un titre')).toBe(0);
  });
});

describe('texte de recherche du catalogue', () => {
  it('minuscules sans accents, espaces réduits', () => {
    expect(normalizeText('  Détection   d’ÉVÉNEMENTS  ')).toBe('detection d’evenements');
  });

  it('titre, domaine et technologies seulement (jamais de nom de personne), champs vides ignorés', () => {
    expect(
      searchText({ title: 'Analyse statique', domain: '', technologies: ['Java', 'PMD'] }),
    ).toBe('analyse statique java pmd');
  });
});

describe('ce qui empêche un étudiant de candidater, quel que soit le sujet (R46, N-4)', () => {
  const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
  const campaign = {
    finPropositions: day('2026-11-30'),
    publicationSujets: day('2027-01-10'),
    ouvertureCandidatures: day('2027-01-15'),
    clotureCandidatures: day('2027-02-05'),
  } as Campagne;
  const open = campaignPhases(campaign, '2027-01-20');
  const blockers = (...args: Parameters<typeof studentBlockers>) =>
    studentBlockers(...args).map(({ status, code, message }) => [status, code, message]);

  it('3CS inscrit de l’année, non affecté, candidatures ouvertes : rien', () => {
    expect(studentBlockers(campaign, open, 'final-year', null)).toEqual([]);
  });

  it('inscription (R46) : 403 hors de la dernière année, 503 si le référentiel ne répond pas', () => {
    expect(blockers(campaign, open, 'not-final-year', null)).toEqual([
      [403, PFE_ERRORS.NOT_IN_SCOPE, NOT_FINAL_YEAR],
    ]);
    expect(blockers(campaign, open, 'unreachable', null)).toEqual([
      [503, 'SERVICE_UNAVAILABLE', ENROLMENT_UNVERIFIED],
    ]);
  });

  it('phase des candidatures : pas encore ouvertes, ou closes', () => {
    expect(blockers(campaign, campaignPhases(campaign, '2027-01-12'), 'final-year', null)).toEqual([
      [409, PFE_ERRORS.CAMPAIGN_CLOSED, 'Les candidatures ouvriront le 15 janvier 2027.'],
    ]);
    expect(blockers(campaign, campaignPhases(campaign, '2027-02-06'), 'final-year', null)).toEqual([
      [409, PFE_ERRORS.CAMPAIGN_CLOSED, 'Les candidatures sont closes depuis le 5 février 2027.'],
    ]);
  });

  it('déjà affecté ; plusieurs raisons dans l’ordre : inscription, phase, affectation', () => {
    expect(blockers(campaign, open, 'final-year', 'PFE-2027-002')).toEqual([
      [
        409,
        PFE_ERRORS.ALREADY_ASSIGNED,
        'Vous êtes déjà affecté au sujet PFE-2027-002 : les candidatures sont fermées pour vous.',
      ],
    ]);
    expect(
      studentBlockers(
        campaign,
        campaignPhases(campaign, '2027-02-06'),
        'not-final-year',
        'PFE-2027-002',
      ).map((blocker) => blocker.status),
    ).toEqual([403, 409, 409]);
  });
});
