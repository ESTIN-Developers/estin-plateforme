import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { apiFailure, fakeApi, OFFICE, signedIn, TEACHER } from '../testing/fake-api';
import { directory, teacher } from '../testing/pfe';
import { SummaryPage } from './summary-page';
import type { SummaryRow } from './types';

const API = '/api/v1/pfe-stages';
const REMIND = `POST ${API}/reminders`;

const row = (changes: Partial<SummaryRow>): SummaryRow => ({
  assignmentId: 'a',
  studentId: 'etu-0001',
  specialty: 'cybersecurity',
  subjectId: 's1',
  subjectTitle: '=Détection',
  domain: 'cybersecurity',
  supervisorId: 'ens-0010',
  assignedAt: '2026-11-10T08:00:00.000Z',
  fileStatus: 'incomplete',
  missingDocuments: ['thesis'],
  defense: null,
  ...changes,
});

const complete = row({
  assignmentId: 'b',
  studentId: 'etu-0002',
  subjectTitle: 'Vision',
  fileStatus: 'complete',
  missingDocuments: [],
  defense: {
    id: 'd1',
    status: 'scheduled',
    startsAt: '2027-06-20T08:00:00.000Z',
    endsAt: '2027-06-20T09:30:00.000Z',
    roomId: 'sal-b101',
    presidentId: 'ens-0009',
  },
});

const students = (ids: string) => `GET /api/v1/core-data/students?ids=${ids}&pageSize=100`;
const byActivity = (path: string, ids: string, active: boolean) =>
  `GET /api/v1/core-data/${path}?ids=${ids}&pageSize=100&active=${active}`;
const person = (id: string, firstName: string, lastName: string) => ({ id, firstName, lastName });

const names: Record<string, unknown> = {
  [students('etu-0001,etu-0002')]: directory([
    person('etu-0001', 'Karim', 'Ouali'),
    person('etu-0002', 'Lina', 'Haddad'),
  ]),
  [byActivity('teachers', 'ens-0009,ens-0010', true)]: directory([
    teacher('ens-0009', 'Idir', 'Saidi'),
    teacher('ens-0010', 'Meriem', 'Lounis'),
  ]),
  [byActivity('teachers', 'ens-0009,ens-0010', false)]: directory([]),
  [byActivity('rooms', 'sal-b101', true)]: directory([{ id: 'sal-b101', label: 'B101' }]),
  [byActivity('rooms', 'sal-b101', false)]: directory([]),
};

function open(routes: Record<string, unknown> = {}) {
  const calls = fakeApi({
    ...signedIn(OFFICE),
    ...names,
    [`GET ${API}/assignment-summary`]: { items: [row({}), complete] },
    ...routes,
  });
  render(<SummaryPage />);
  return calls;
}

/** jsdom ne télécharge rien : on retient le fichier que la page a produit. */
function captureDownload() {
  const files: Blob[] = [];
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: (blob: Blob) => (files.push(blob), 'blob:csv'),
      revokeObjectURL: () => undefined,
    }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  return files;
}

const select = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const exportButton = () => screen.getByRole('button', { name: 'Exporter en CSV' });

describe('récapitulatif des affectations', () => {
  it('réservé à la scolarité', async () => {
    fakeApi(signedIn(TEACHER));
    render(<SummaryPage />);
    expect(await screen.findByText('Accès réservé')).toBeTruthy();
  });

  // Placé avant les autres : les noms lus restent ensuite en mémoire.
  it('ne produit aucun fichier tant que les noms n’ont pas pu être lus', async () => {
    const files = captureDownload();
    const down = apiFailure(503, 'SERVICE_UNAVAILABLE', 'Référentiel indisponible.');
    open(Object.fromEntries(Object.keys(names).map((route) => [route, down])));
    await screen.findByRole('table');
    fireEvent.click(exportButton());
    expect(
      await screen.findByText('Le fichier n’a pas été produit. Référentiel indisponible.'),
    ).toBeTruthy();
    expect(files).toHaveLength(0);
  });

  it('exporte les lignes filtrées avec les noms, formules neutralisées', async () => {
    const files = captureDownload();
    open();
    await screen.findByRole('table');
    select('Dossier', 'incomplete');
    fireEvent.click(exportButton());
    await waitFor(() => expect(files).toHaveLength(1));
    const lines = (await files[0]?.text())?.split('\r\n');
    expect(lines?.[1]).toBe(
      '"Karim Ouali";"Cybersécurité";"\'=Détection";"Cybersécurité";"Dr Meriem Lounis";' +
        '"10/11/2026";"Incomplet";"Mémoire final";"Non programmée";"";"";""',
    );
    expect(lines).toHaveLength(3);
  });

  it('combine les filtres et n’exporte pas une liste vide', async () => {
    open();
    await screen.findByRole('table');
    select('Soutenance', 'yes');
    expect(within(screen.getByRole('table')).getByText('Vision')).toBeTruthy();
    expect(screen.getByText('1 affectation')).toBeTruthy();
    select('Dossier', 'incomplete');
    expect(screen.getByText('Aucune affectation ne correspond à ces filtres.')).toBeTruthy();
    expect(exportButton().hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('Aucune ligne à exporter.')).toBeTruthy();
  });

  it('relance un seul dossier, et seulement s’il est incomplet', async () => {
    const calls = open({ [REMIND]: { files: 1, sent: 1, skipped: 0 } });
    fireEvent.click(
      await screen.findByRole('button', { name: 'Relancer pour le dossier de Karim Ouali' }),
    );
    expect(screen.getAllByRole('button', { name: /^Relancer/ })).toHaveLength(1);
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Envoyer les rappels' }),
    );
    expect(await screen.findByText('1 rappel envoyé.')).toBeTruthy();
    expect(calls.find((call) => call.route === REMIND)?.body).toEqual({ fileIds: ['a'] });
  });
});
