import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import {
  apiError,
  findAlert,
  pageOf,
  projectSummary,
  subjectSummary,
  validationError,
} from '../../testing/fixtures';
import { AdminProjectsPage } from './projects-page';

vi.mock('../../api');

const incomplete = projectSummary({ id: 8 });
const complete = projectSummary({
  id: 9,
  student: { id: 'etu-0043', firstName: 'Lina', lastName: 'Mansouri' },
  subject: subjectSummary({ ref: 'PFE-2027-015', status: 'closed' }),
  complete: true,
  missingDocuments: [],
});
const scheduled = projectSummary({
  id: 10,
  student: { id: 'etu-0044', firstName: null, lastName: null },
  complete: true,
  missingDocuments: [],
  defenseRef: 'S-0412',
});

beforeEach(() => {
  vi.mocked(api.listProjects).mockResolvedValue(pageOf([incomplete, complete, scheduled]));
  vi.mocked(api.sendProjectReminder).mockResolvedValue({ recipients: ['etu-0042'] });
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

it('écrit le filtre et la recherche appliqués dans l’adresse', async () => {
  window.history.replaceState(null, '', '/pfe/administration/dossiers');
  render(<AdminProjectsPage />);
  await screen.findByRole('table', { name: 'Dossiers' });
  fireEvent.click(screen.getByRole('button', { name: 'Incomplets' }));
  expect(window.location.search).toBe('?filtre=incomplete');
  fireEvent.change(screen.getByLabelText('Rechercher'), { target: { value: ' Haddad ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Rechercher' }));
  expect(window.location.search).toBe('?filtre=incomplete&q=Haddad');
});

it('reprend la recherche de l’adresse', async () => {
  window.history.replaceState(null, '', '/pfe/administration/dossiers?q=Haddad');
  render(<AdminProjectsPage />);
  await screen.findByRole('table', { name: 'Dossiers' });
  expect(api.listProjects).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'Haddad' }));
  expect((screen.getByLabelText('Rechercher') as HTMLInputElement).value).toBe('Haddad');
});

async function rows() {
  const table = await screen.findByRole('table', { name: 'Dossiers' });
  return within(table).getAllByRole('row').slice(1);
}

describe('suivi des dossiers (scolarité)', () => {
  it('affiche le titre et l’état de chaque dossier', async () => {
    render(<AdminProjectsPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Suivi des dossiers');

    const [first, second, third] = await rows();
    expect(first?.textContent).toContain('Yacine Haddad');
    expect(first?.textContent).toContain('PFE-2027-014');
    expect(first?.textContent).toContain('Samia Belkacem');
    expect(first?.textContent).toContain('Manque\u00a0: Mémoire final, Rapport de plagiat');
    expect(
      within(first as HTMLElement).getByRole('button', {
        name: 'Envoyer un rappel pour le dossier de Yacine Haddad',
      }),
    ).toBeTruthy();
    expect(second?.textContent).toContain('Complet');
    expect(
      within(second as HTMLElement)
        .getByRole('link', { name: 'Programmer la soutenance de Lina Mansouri' })
        .getAttribute('href'),
    ).toBe('/pfe/administration/soutenances/programmer/9');
    expect(third?.textContent).toContain('—');
    expect(third?.textContent).toContain('etu-0044');
    expect(
      within(third as HTMLElement)
        .getByRole('link', { name: 'S-0412' })
        .getAttribute('href'),
    ).toBe('/pfe/administration/soutenances/S-0412');
    expect(api.listProjects).toHaveBeenCalledWith({ page: 1, pageSize: 25 });
  });

  it('filtre sur le filtre donné par l’adresse (lien de l’accueil)', async () => {
    window.history.replaceState(null, '', '/pfe/administration/dossiers?filtre=complete');
    render(<AdminProjectsPage />);
    await rows();
    expect(api.listProjects).toHaveBeenCalledWith({ filter: 'complete', page: 1, pageSize: 25 });
    expect(api.listProjects).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole('button', { name: 'Complets à programmer' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('recherche et filtre les dossiers', async () => {
    render(<AdminProjectsPage />);
    await rows();
    fireEvent.change(screen.getByLabelText(/^Rechercher/), { target: { value: ' PFE-2027-014 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rechercher' }));
    await waitFor(() =>
      expect(api.listProjects).toHaveBeenLastCalledWith({
        q: 'PFE-2027-014',
        page: 1,
        pageSize: 25,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Incomplets' }));
    await waitFor(() =>
      expect(api.listProjects).toHaveBeenLastCalledWith({
        filter: 'incomplete',
        q: 'PFE-2027-014',
        page: 1,
        pageSize: 25,
      }),
    );
  });

  it('place l’erreur de la recherche sous son champ (VALIDATION_FAILED)', async () => {
    vi.mocked(api.listProjects).mockRejectedValue(
      validationError([{ path: 'query.q', message: 'Recherche trop longue.' }]),
    );
    render(<AdminProjectsPage />);
    await screen.findByText('Recherche trop longue.');
    expect(screen.getByLabelText(/^Rechercher/).getAttribute('aria-invalid')).toBe('true');
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.listProjects).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Le service PFE est momentanément indisponible.'),
    );
    render(<AdminProjectsPage />);
    await findAlert('error', 'Le service PFE est momentanément indisponible.');
  });

  it('envoie un rappel des pièces manquantes', async () => {
    render(<AdminProjectsPage />);
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Envoyer un rappel pour le dossier de Yacine Haddad',
      }),
    );
    const sent = await findAlert('success', 'Rappel envoyé à Yacine Haddad (étudiant).');
    expect(api.sendProjectReminder).toHaveBeenCalledWith(8);
    // Focus sur la confirmation (N-2).
    await waitFor(() => expect(document.activeElement).toBe(sent));
  });

  it('montre le refus d’un rappel, puis l’efface à la tentative suivante', async () => {
    vi.mocked(api.sendProjectReminder)
      .mockRejectedValueOnce(
        apiError(409, 'RESOURCE_CONFLICT', 'Le dossier est complet : aucun rappel à envoyer.'),
      )
      .mockResolvedValueOnce({ recipients: ['ens-0007'] });
    render(<AdminProjectsPage />);
    const button = await screen.findByRole('button', {
      name: 'Envoyer un rappel pour le dossier de Yacine Haddad',
    });
    fireEvent.click(button);
    const refused = await findAlert('error', 'Le dossier est complet : aucun rappel à envoyer.');
    // Focus sur le message de l'API (N-2).
    await waitFor(() => expect(document.activeElement).toBe(refused));
    fireEvent.click(button);
    await findAlert('success', 'Rappel envoyé à Samia Belkacem (encadrant).');
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });
});
