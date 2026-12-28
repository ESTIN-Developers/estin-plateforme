import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiFailure, fakeApi, OFFICE, signedIn, TEACHER } from '../testing/fake-api';
import { IndicatorsPage } from './indicators-page';
import type { Indicators } from './types';

const API = '/api/v1/pfe-stages';
const REMIND = `POST ${API}/reminders`;

const indicators = (incomplete = 3): Indicators => ({
  academicYear: '2026-2027',
  specialty: null,
  generatedAt: '2027-03-01T08:00:00.000Z',
  subjects: {
    byStatus: {
      draft: 1,
      submitted: 2,
      in_review: 1,
      approved: 5,
      rejected: 0,
      changes_requested: 0,
      closed: 4,
    },
    capacity: 12,
    placesTaken: 7,
    withoutApplication: 2,
    withoutAssignment: 3,
  },
  applications: { byStatus: { pending: 6, accepted: 7, rejected: 2, withdrawn: 1 } },
  students: { applicants: 10, assigned: 7, unassigned: 3 },
  files: {
    complete: 4,
    incomplete,
    missing: { authorization: 1, thesis: 2, plagiarism_report: 3 },
  },
  defenses: {
    byStatus: { scheduled: 1, held: 0, report_submitted: 0, archived: 0 },
    toSchedule: 3,
    upcoming: 1,
  },
});

function open(routes: Record<string, unknown> = {}) {
  const calls = fakeApi({
    ...signedIn(OFFICE),
    [`GET ${API}/indicators`]: indicators(),
    ...routes,
  });
  render(<IndicatorsPage />);
  return calls;
}
const figure = (label: string) =>
  screen.queryByText(label)?.closest('dt')?.nextSibling?.textContent;
const remind = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Relancer les dossiers incomplets' }));
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Envoyer les rappels' }),
  );
};

describe('indicateurs du suivi', () => {
  it('réservés à la scolarité', async () => {
    fakeApi(signedIn(TEACHER));
    render(<IndicatorsPage />);
    expect(await screen.findByText('Accès réservé')).toBeTruthy();
  });

  it('chaque chiffre à traiter mène à la page où agir', async () => {
    open();
    const link = await screen.findByRole('link', { name: 'En attente de votre décision' });
    expect(link.getAttribute('href')).toBe('/pfe-stages/sujets');
    expect(figure('En attente de votre décision')).toBe('3');
    expect(figure('Places prises')).toBe('7 sur 12');
    expect(screen.getByRole('link', { name: 'Incomplets' }).getAttribute('href')).toBe(
      '/pfe-stages/suivi/affectations',
    );
  });

  it('filtre les chiffres par spécialité', async () => {
    open({ [`GET ${API}/indicators?specialty=cybersecurity`]: indicators(8) });
    await screen.findByRole('heading', { name: 'Dossiers' });
    expect(figure('Incomplets')).toBe('3');
    fireEvent.change(screen.getByLabelText('Spécialité'), { target: { value: 'cybersecurity' } });
    await waitFor(() => expect(figure('Incomplets')).toBe('8'));
  });

  it('relance après confirmation et dit combien de personnes l’avaient déjà été', async () => {
    const calls = open({ [REMIND]: { files: 3, sent: 2, skipped: 1 } });
    await remind();
    expect(
      await screen.findByText(
        '2 rappels envoyés. 1 personne déjà relancée il y a moins de 24 heures.',
      ),
    ).toBeTruthy();
    expect(calls.find((call) => call.route === REMIND)?.body).toEqual({});
  });

  it('dit qu’aucun rappel n’est parti quand tout le monde a déjà été relancé', async () => {
    open({ [REMIND]: { files: 3, sent: 0, skipped: 4 } });
    await remind();
    expect(
      await screen.findByText(
        'Aucun rappel envoyé. 4 personnes déjà relancées il y a moins de 24 heures.',
      ),
    ).toBeTruthy();
  });

  it('garde la confirmation ouverte quand l’envoi échoue', async () => {
    open({ [REMIND]: apiFailure(503, 'SERVICE_UNAVAILABLE', 'Service indisponible.') });
    await remind();
    expect(
      await within(screen.getByRole('dialog')).findByText('Service indisponible.'),
    ).toBeTruthy();
  });

  it('ne propose pas de relance sans dossier incomplet', async () => {
    open({ [`GET ${API}/indicators`]: indicators(0) });
    await screen.findByRole('heading', { name: 'Dossiers' });
    expect(screen.queryByRole('button', { name: /Relancer/ })).toBeNull();
  });
});
