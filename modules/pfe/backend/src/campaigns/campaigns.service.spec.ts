import { describe, expect, it } from 'vitest';
import type { Campagne } from '../generated/prisma/client.js';
import {
  calendarErrors,
  campaignPhases,
  campaignYear,
  currentPhase,
  slotErrors,
  slotStartTimes,
} from './campaigns.service.js';

/** Règles pures de la campagne (sans base) ; le comportement complet est dans campaigns.service.db.spec.ts. */

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const campaign = (overrides: Partial<Campagne> = {}): Campagne => ({
  id: 1,
  annee: '2026-2027',
  active: true,
  finPropositions: day('2026-11-30'),
  publicationSujets: day('2026-12-07'),
  ouvertureCandidatures: day('2026-12-09'),
  clotureCandidatures: day('2027-01-15'),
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

describe('règles pures de la campagne', () => {
  it('phases (ancien CampagneService.phases) : bornes incluses', () => {
    expect(campaignPhases(campaign(), '2026-11-30')).toEqual({
      proposalsOpen: true,
      subjectsPublished: false,
      applicationsOpen: false,
      applicationsClosed: false,
    });
    expect(campaignPhases(campaign(), '2026-12-07')).toMatchObject({
      proposalsOpen: false,
      subjectsPublished: true,
      applicationsOpen: false,
    });
    expect(campaignPhases(campaign(), '2027-01-15')).toMatchObject({
      applicationsOpen: true,
      applicationsClosed: false,
    });
    expect(campaignPhases(campaign(), '2027-01-16')).toMatchObject({
      applicationsOpen: false,
      applicationsClosed: true,
    });
  });

  it('phase courante du contrat', () => {
    const c = campaign();
    expect(currentPhase(c, '2026-11-30', null)).toBe('proposals');
    expect(currentPhase(c, '2026-12-01', null)).toBe('review');
    expect(currentPhase(c, '2026-12-08', null)).toBe('review');
    expect(currentPhase(c, '2026-12-09', null)).toBe('applications');
    expect(currentPhase(c, '2027-01-16', null)).toBe('assignment');
    expect(currentPhase(c, '2027-01-16', '2027-06-15')).toBe('assignment');
    expect(currentPhase(c, '2027-06-15', '2027-06-15')).toBe('defenses');
    expect(currentPhase(campaign({ active: false }), '2026-12-09', null)).toBe('closed');
  });

  it("année du contrat : l'année des soutenances", () => {
    expect(campaignYear('2026-2027')).toBe(2027);
    expect(campaignYear('2027')).toBe(2027);
    expect(() => campaignYear('campagne')).toThrow();
  });

  it('départs possibles dans une plage, toutes les 30 minutes, selon la durée', () => {
    expect(slotStartTimes('08:30', '12:00', 60)).toEqual([
      '08:30',
      '09:00',
      '09:30',
      '10:00',
      '10:30',
      '11:00',
    ]);
    expect(slotStartTimes('14:00', '14:45', 45)).toEqual(['14:00']);
    expect(slotStartTimes('14:00', '14:30', 45)).toEqual([]);
  });

  describe('calendrier dans l’ordre des phases (LOG-5)', () => {
    const calendar = {
      proposalsDeadline: '2026-11-30',
      subjectsPublication: '2026-12-07',
      applicationsOpening: '2026-12-07',
      applicationsClosing: '2027-01-15',
    };

    it('fin des propositions ≤ publication ≤ ouverture < clôture : aucune erreur (égalités admises)', () => {
      expect(calendarErrors(calendar)).toEqual([]);
      expect(
        calendarErrors({
          proposalsDeadline: '2026-12-07',
          subjectsPublication: '2026-12-07',
          applicationsOpening: '2026-12-07',
          applicationsClosing: '2026-12-08',
        }),
      ).toEqual([]);
    });

    it('propositions qui finissent après la publication → erreur sur subjectsPublication', () => {
      // Cas de la recette : propositions jusqu'au 16 février, candidatures ouvertes en décembre.
      expect(
        calendarErrors({
          proposalsDeadline: '2027-02-16',
          subjectsPublication: '2026-12-15',
          applicationsOpening: '2026-12-15',
          applicationsClosing: '2027-01-07',
        }),
      ).toEqual([
        {
          path: 'subjectsPublication',
          rule: 'NOT_BEFORE_PROPOSALS_DEADLINE',
          message:
            'La publication des sujets ne peut pas précéder la fin des propositions (16 février 2027).',
        },
      ]);
    });

    it('les erreurs suivent l’ordre des champs : publication, ouverture, clôture', () => {
      expect(
        calendarErrors({
          proposalsDeadline: '2026-12-20',
          subjectsPublication: '2026-12-10',
          applicationsOpening: '2026-12-09',
          applicationsClosing: '2026-12-09',
        }).map((field) => [field.path, field.rule]),
      ).toEqual([
        ['subjectsPublication', 'NOT_BEFORE_PROPOSALS_DEADLINE'],
        ['applicationsOpening', 'NOT_BEFORE_SUBJECTS_PUBLICATION'],
        ['applicationsClosing', 'AFTER_APPLICATIONS_OPENING'],
      ]);
    });
  });

  describe('plage de soutenance (LOG-6)', () => {
    const today = '2026-12-18';

    it("aujourd'hui ou plus tard, fin après le début : aucune erreur", () => {
      expect(slotErrors({ date: today, start: '08:00', end: '10:00' }, today)).toEqual([]);
      expect(slotErrors({ date: '2027-06-15', start: '08:30', end: '12:00' }, today)).toEqual([]);
    });

    it('date passée → erreur sur date ; fin avant le début → erreur sur end', () => {
      expect(slotErrors({ date: '2026-01-10', start: '08:00', end: '10:00' }, today)).toEqual([
        {
          path: 'date',
          rule: 'NOT_IN_PAST',
          message: "La plage doit être aujourd'hui ou à une date à venir.",
        },
      ]);
      expect(
        slotErrors({ date: '2026-12-17', start: '10:00', end: '09:00' }, today).map(
          (field) => field.path,
        ),
      ).toEqual(['date', 'end']);
    });
  });
});
