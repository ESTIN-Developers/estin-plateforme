import { describe, expect, it } from 'vitest';
import { campaignPhases } from '../campaigns/campaigns.service.js';
import type { Campagne } from '../generated/prisma/client.js';
import { withdrawalRefusal } from './applications.service.js';

/** Règles pures des candidatures (sans base) ; le comportement complet est dans applications.service.db.spec.ts. */

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const campaign = (overrides: Partial<Campagne> = {}): Campagne => ({
  id: 1,
  annee: '2026-2027',
  active: true,
  finPropositions: day('2026-11-30'),
  publicationSujets: day('2026-12-07'),
  ouvertureCandidatures: day('2026-12-19'),
  clotureCandidatures: day('2026-12-28'),
  maxCandidatures: 3,
  minSujetsParEnseignant: 2,
  maxSujetsParEnseignant: 3,
  maxEtudiantsParSujet: 2,
  dureeSoutenanceMin: 60,
  tailleMaxMemoireMo: 20,
  tailleMaxDocumentMo: 10,
  remplacementAutorise: true,
  updatedAt: new Date(),
  ...overrides,
});

describe('retrait d’une candidature : message selon la phase (LOG-3)', () => {
  const refusal = (c: Campagne, today: string) => withdrawalRefusal(c, campaignPhases(c, today));

  it('candidatures ouvertes (bornes incluses) : retrait possible', () => {
    expect(refusal(campaign(), '2026-12-19')).toBeNull();
    expect(refusal(campaign(), '2026-12-28')).toBeNull();
  });

  it('pas encore ouvertes : « ouvriront le … », jamais « closes depuis » une date à venir', () => {
    expect(refusal(campaign(), '2026-12-18')).toBe(
      'Les candidatures ouvriront le 19 décembre 2026 : la candidature pourra être retirée à partir de cette date.',
    );
  });

  it('closes : « closes depuis le … »', () => {
    expect(refusal(campaign(), '2026-12-29')).toBe(
      'Les candidatures sont closes depuis le 28 décembre 2026 : la candidature ne peut plus être retirée.',
    );
  });

  it('campagne close (même avec des dates à venir) : la campagne est close', () => {
    expect(refusal(campaign({ active: false }), '2026-12-20')).toBe(
      'La campagne 2026-2027 est close : la candidature ne peut plus être retirée.',
    );
  });
});
