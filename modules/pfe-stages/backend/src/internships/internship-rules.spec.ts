import { ApiException } from '@estin/shell-nest';
import type { ValidationDetail } from '@estin/shell-errors';
import { describe, expect, it } from 'vitest';
import { contentErrors, parseDay, readContent, readDecision } from './internship-rules.js';

const declaration = {
  organizationName: 'Sonatrach, division informatique',
  organizationAddress: 'Hydra, Alger',
  representativeName: 'Samir Cherif, directeur des systèmes d’information',
  coSupervisorName: 'Karim Mebarki',
  coSupervisorEmail: 'k.mebarki@sonatrach.dz',
  topic: 'Supervision du réseau',
  workProgram: 'Concevoir et déployer un tableau de bord de supervision.',
  startsOn: '2027-02-01',
  endsOn: '2027-06-30',
};

const errorsOf = (changes: object) => contentErrors(readContent({ ...declaration, ...changes }));
const rules = (errors: { path: string; rule: string }[]) =>
  errors.map(({ path, rule }) => `${path} ${rule}`);

/** Champs refusés par une lecture qui lève VALIDATION_FAILED. */
function refused(read: () => unknown): string[] {
  try {
    read();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiException);
    return rules(((error as ApiException).body.detail as ValidationDetail).fields);
  }
  throw new Error('la lecture aurait dû échouer');
}

describe('lecture de la déclaration', () => {
  it('retire les espaces et complète le pays et la confidentialité', () => {
    const content = readContent({
      ...declaration,
      organizationName: '  Sonatrach  ',
      coSupervisorEmail: ' k@sonatrach.dz ',
    });
    expect(content).toMatchObject({
      organizationName: 'Sonatrach',
      coSupervisorEmail: 'k@sonatrach.dz',
      organizationCountry: 'DZ',
      organizationPhone: '',
      confidentialReport: false,
    });
  });

  it('refuse les champs inconnus et les types faux', () => {
    const read = () =>
      readContent({ ...declaration, status: 'approved', confidentialReport: 'oui' });
    expect(refused(read)).toEqual(['status NOT_ALLOWED', 'confidentialReport TYPE']);
  });
});

describe('contenu de la déclaration', () => {
  it.each([
    ['sans champ facultatif', {}],
    [
      'avec tous les champs',
      {
        organizationPhone: '+213 21 12 34 56',
        organizationEmail: 'contact@sonatrach.dz',
        coSupervisorPosition: 'Chef de service',
        coSupervisorPhone: '0555 12 34 56',
        confidentialReport: true,
      },
    ],
    ['à l’étranger', { organizationCountry: 'FR' }],
    ['adresse de tout domaine', { coSupervisorEmail: 'tuteur@entreprise.com' }],
  ])('accepte une déclaration %s', (_, changes) => {
    expect(errorsOf(changes)).toEqual([]);
  });

  it.each([
    ['organizationName', ' ', 'REQUIRED'],
    ['organizationName', 'A', 'MIN_LENGTH'],
    ['organizationName', 'é'.repeat(201), 'MAX_LENGTH'],
    ['organizationAddress', 'Alg', 'MIN_LENGTH'],
    ['organizationCountry', 'dz', 'FORMAT'],
    ['organizationCountry', 'DZA', 'FORMAT'],
    ['representativeName', '', 'REQUIRED'],
    ['representativeName', 'x'.repeat(201), 'MAX_LENGTH'],
    ['organizationPhone', 'abc123456', 'FORMAT'],
    ['organizationPhone', '1'.repeat(31), 'MAX_LENGTH'],
    ['organizationEmail', 'pas-une-adresse', 'FORMAT'],
    ['organizationEmail', `${'a'.repeat(250)}@b.dz`, 'MAX_LENGTH'],
    ['coSupervisorName', '', 'REQUIRED'],
    ['coSupervisorPosition', 'x'.repeat(121), 'MAX_LENGTH'],
    ['coSupervisorEmail', '', 'REQUIRED'],
    ['coSupervisorEmail', 'x', 'FORMAT'],
    ['coSupervisorEmail', 'Karim <k@sonatrach.dz>', 'FORMAT'],
    ['coSupervisorEmail', 'k..m@sonatrach.dz', 'FORMAT'],
    ['coSupervisorEmail', `${'a'.repeat(250)}@b.dz`, 'MAX_LENGTH'],
    ['coSupervisorPhone', '12345', 'FORMAT'],
    ['topic', 'abcd', 'MIN_LENGTH'],
    ['topic', '  abc  ', 'MIN_LENGTH'],
    ['workProgram', '', 'REQUIRED'],
    ['workProgram', 'trop court', 'MIN_LENGTH'],
    ['workProgram', 'x'.repeat(3001), 'MAX_LENGTH'],
    ['startsOn', '', 'REQUIRED'],
    ['startsOn', '01/02/2027', 'FORMAT'],
    ['startsOn', '2027-02-30', 'FORMAT'],
    ['endsOn', '', 'REQUIRED'],
    ['endsOn', '2027-13-01', 'FORMAT'],
  ])('refuse %s = « %s » (%s)', (field, value, rule) => {
    expect(rules(errorsOf({ [field]: value }))).toEqual([`${field} ${rule}`]);
  });
});

describe('durée de quatre à six mois, dernier jour inclus', () => {
  it.each([
    ['2027-02-01', '2027-05-31'],
    ['2027-02-01', '2027-07-31'],
    // Les mois ajoutés s'arrêtent à la fin du mois visé, comme dans PostgreSQL.
    ['2026-08-31', '2026-12-30'],
    ['2026-08-31', '2027-02-27'],
    ['2027-08-31', '2028-02-28'],
    ['2026-10-31', '2027-02-27'],
    ['2028-02-29', '2028-06-28'],
    ['2028-02-29', '2028-08-28'],
  ])('accepte du %s au %s', (startsOn, endsOn) => {
    expect(errorsOf({ startsOn, endsOn })).toEqual([]);
  });

  it.each([
    ['2027-02-01', '2027-05-30', 'MINIMUM'],
    ['2027-02-01', '2027-08-01', 'MAXIMUM'],
    ['2027-02-01', '2027-02-01', 'MINIMUM'],
    ['2027-02-01', '2027-01-01', 'MINIMUM'],
    ['2026-08-31', '2026-12-29', 'MINIMUM'],
    ['2026-08-31', '2027-02-28', 'MAXIMUM'],
    ['2027-08-31', '2028-02-29', 'MAXIMUM'],
    ['2026-10-31', '2027-02-26', 'MINIMUM'],
    ['2028-02-29', '2028-08-29', 'MAXIMUM'],
  ])('refuse du %s au %s (%s)', (startsOn, endsOn, rule) => {
    expect(rules(errorsOf({ startsOn, endsOn }))).toEqual([`endsOn ${rule}`]);
  });

  it('lit un jour à minuit UTC, sans décalage', () => {
    expect(parseDay('2027-02-01')?.toISOString()).toBe('2027-02-01T00:00:00.000Z');
    expect(parseDay('2027-02-29')).toBeNull();
    expect(parseDay('0000-01-01')).toBeNull();
  });
});

describe('décision de la scolarité', () => {
  const reason = 'L’organisme n’a pas confirmé le co-encadrant.';

  it('valide en ignorant un motif', () => {
    expect(readDecision({ decision: 'approval', reason })).toEqual({
      status: 'approved',
      reason: null,
      partnershipConfirmed: false,
    });
  });

  it('refuse avec un motif sans espaces autour', () => {
    expect(readDecision({ decision: 'rejection', reason: `  ${reason}  ` })).toMatchObject({
      status: 'rejected',
      reason,
    });
  });

  it.each([
    ['refus sans motif', { decision: 'rejection' }, 'reason REQUIRED'],
    ['motif vide', { decision: 'rejection', reason: '     ' }, 'reason REQUIRED'],
    ['motif trop court', { decision: 'rejection', reason: 'non' }, 'reason MIN_LENGTH'],
    ['motif trop long', { decision: 'rejection', reason: 'é'.repeat(2001) }, 'reason MAX_LENGTH'],
    ['décision inconnue', { decision: 'change_request', reason }, 'decision NOT_ALLOWED'],
    ['aucune décision', {}, 'decision NOT_ALLOWED'],
    ['champ inconnu', { decision: 'approval', x: 1 }, 'x NOT_ALLOWED'],
    [
      'confirmation non booléenne',
      { decision: 'approval', partnershipConfirmed: 'true' },
      'partnershipConfirmed TYPE',
    ],
  ])('%s : refusé', (_, body, error) => {
    expect(refused(() => readDecision(body))).toEqual([error]);
  });
});
