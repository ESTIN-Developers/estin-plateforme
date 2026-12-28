import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFailure, fakeApi, OFFICE, signedIn, TEACHER } from '../testing/fake-api';
import { defense, DEFENSE_ID, FILE_ID, version } from '../testing/pfe';
import { ArchivesPage } from './archives-page';

const LIST = 'GET /api/v1/pfe-stages/archives?academicYear=2026-2027';

const archive = {
  ...defense({
    status: 'archived',
    archivedAt: '2027-07-01T08:00:00.000Z',
    report: { ...version('thesis'), id: 'report-1' },
  }),
  documents: [version('thesis')],
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-03-01T08:00:00.000Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

function open(routes: Record<string, unknown> = {}) {
  const calls = fakeApi({ ...signedIn(OFFICE), [LIST]: { items: [archive] }, ...routes });
  render(<ArchivesPage />);
  return calls;
}
const href = (label: RegExp) => screen.getByRole('link', { name: label }).getAttribute('href');

describe('archives', () => {
  it('réservées à la scolarité', async () => {
    fakeApi(signedIn(TEACHER));
    render(<ArchivesPage />);
    expect(await screen.findByText('Accès réservé')).toBeTruthy();
  });

  it('télécharge chaque pièce, le rapport et le dossier entier par un lien direct', async () => {
    open();
    await screen.findByRole('table');
    const api = '/api/v1/pfe-stages';
    expect(href(/^Mémoire final de/)).toBe(
      `${api}/files/${FILE_ID}/versions/version-thesis/content`,
    );
    expect(href(/^Rapport de soutenance de/)).toBe(
      `${api}/defenses/${DEFENSE_ID}/reports/report-1/content`,
    );
    expect(href(/\(ZIP\)$/)).toBe(`${api}/archives/${DEFENSE_ID}/content`);
  });

  it('propose l’année en cours et les cinq précédentes', async () => {
    open({ 'GET /api/v1/pfe-stages/archives?academicYear=2025-2026': { items: [] } });
    await screen.findByRole('table');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      '2026-2027',
      '2025-2026',
      '2024-2025',
      '2023-2024',
      '2022-2023',
      '2021-2022',
    ]);
    fireEvent.change(screen.getByLabelText('Année universitaire'), {
      target: { value: '2025-2026' },
    });
    expect(await screen.findByText(/Aucun dossier archivé pour cette année/)).toBeTruthy();
  });

  it('cherche à la validation du formulaire', async () => {
    const calls = open({ [`${LIST}&q=Ouali`]: { items: [] } });
    await screen.findByRole('table');
    fireEvent.change(screen.getByLabelText('Étudiant, encadrant ou sujet'), {
      target: { value: ' Ouali ' },
    });
    expect(calls.map((call) => call.route)).not.toContain(`${LIST}&q=Ouali`);
    fireEvent.click(screen.getByRole('button', { name: 'Rechercher' }));
    await waitFor(() => expect(calls.map((call) => call.route)).toContain(`${LIST}&q=Ouali`));
    expect(
      await screen.findByText('Aucun dossier archivé ne correspond à cette recherche.'),
    ).toBeTruthy();
  });

  it('dit l’échec de la recherche', async () => {
    open({ [LIST]: apiFailure(503, 'SERVICE_UNAVAILABLE', 'Référentiel indisponible.') });
    expect(await screen.findByText('Référentiel indisponible.')).toBeTruthy();
  });
});
