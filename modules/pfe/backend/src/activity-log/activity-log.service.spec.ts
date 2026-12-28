import { Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PfePrismaService } from '../database/pfe-prisma.service.js';
import type { JournalEntry } from '../generated/prisma/client.js';
import type { ReferentielClient } from '../referentiel/referentiel.client.js';
import { FakeReferentiel } from '../testing/fake-referentiel.js';
import { ActivityLogService } from './activity-log.service.js';

/**
 * Auteurs des lignes du journal et de l'historique (`toViews`, sans base) : toujours l'identifiant,
 * les noms s'ils sont connus du référentiel (comme `personView` partout ailleurs) ; `null`
 * seulement pour une opération automatique. Le comportement complet est dans
 * activity-log.service.db.spec.ts.
 */

const entry = (id: number, personId: string | null): JournalEntry => ({
  id,
  createdAt: new Date('2026-12-01T09:00:00.000Z'),
  personId,
  categorie: 'SUJET',
  action: 'Sujet validé',
  objet: 'PFE-2027-001',
  cote: 'PFE-2027-001',
  detail: null,
});

describe('auteurs du journal (toViews)', () => {
  const referentiel = new FakeReferentiel();
  const service = new ActivityLogService(
    {} as PfePrismaService,
    referentiel as unknown as ReferentielClient,
  );

  beforeEach(() => {
    referentiel.people.clear();
    referentiel.unavailable = false;
    referentiel.addPeople(
      { id: 'ens-0010', firstName: 'Meriem', lastName: 'Lounis', email: null },
      // Semé, mais `adm-…` n'est jamais résolu (P2 n'expose pas le personnel administratif).
      { id: 'adm-0001', firstName: 'Farida', lastName: 'Mansouri', email: null },
    );
    vi.restoreAllMocks();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  const persons = async (...entries: JournalEntry[]) =>
    (await service.toViews(entries)).map((view) => view.person);

  it('auteur nommé par le référentiel : identifiant, prénom et nom', async () => {
    expect(await persons(entry(1, 'ens-0010'))).toEqual([
      { id: 'ens-0010', firstName: 'Meriem', lastName: 'Lounis' },
    ]);
  });

  it('personnel administratif `adm-…` : son identifiant, noms null', async () => {
    expect(await persons(entry(1, 'adm-0001'))).toEqual([
      { id: 'adm-0001', firstName: null, lastName: null },
    ]);
  });

  it('référentiel injoignable : identifiant de chaque auteur, noms null', async () => {
    referentiel.unavailable = true;
    expect(await persons(entry(1, 'ens-0010'), entry(2, 'adm-0001'))).toEqual([
      { id: 'ens-0010', firstName: null, lastName: null },
      { id: 'adm-0001', firstName: null, lastName: null },
    ]);
  });

  it('référentiel en erreur (exception inattendue) : identifiant, noms null', async () => {
    vi.spyOn(referentiel, 'getPeople').mockRejectedValue(new Error('réseau coupé'));
    expect(await persons(entry(1, 'ens-0010'))).toEqual([
      { id: 'ens-0010', firstName: null, lastName: null },
    ]);
  });

  it('auteur inconnu du référentiel : son identifiant, noms null', async () => {
    expect(await persons(entry(1, 'ens-9999'))).toEqual([
      { id: 'ens-9999', firstName: null, lastName: null },
    ]);
  });

  it('opération automatique (sans auteur) : null', async () => {
    expect(await persons(entry(1, null))).toEqual([null]);
  });
});
