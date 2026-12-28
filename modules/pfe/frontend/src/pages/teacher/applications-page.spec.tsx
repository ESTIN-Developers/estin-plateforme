import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import {
  apiError,
  application,
  findAlert,
  subjectSummary,
  validationError,
} from '../../testing/fixtures';
import { TeacherApplicationsPage } from './applications-page';

vi.mock('../../api');

const pending = application({ message: 'J’ai déjà travaillé avec Kafka.' });
const accepted = application({
  id: 12,
  status: 'accepted',
  student: { id: 'etu-0043', firstName: 'Lina', lastName: 'Mansouri' },
});
const rejected = application({
  id: 13,
  status: 'rejected',
  student: { id: 'etu-0044', firstName: null, lastName: null },
  rejectionReason: 'Profil trop éloigné du sujet.',
});

beforeEach(() => {
  vi.mocked(api.listReceivedApplications).mockResolvedValue({
    data: [pending, accepted, rejected],
  });
  vi.mocked(api.listMySubjects).mockResolvedValue({
    data: [subjectSummary(), subjectSummary({ ref: 'PFE-2027-015', status: 'draft' })],
  });
  vi.mocked(api.acceptApplication).mockResolvedValue({
    id: 4,
    studentId: 'etu-0042',
    subjectRef: 'PFE-2027-014',
    projectId: 4,
  });
  vi.mocked(api.rejectApplication).mockResolvedValue(undefined);
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

it('écrit le sujet et le statut choisis dans l’adresse', async () => {
  window.history.replaceState(null, '', '/pfe/enseignant/candidatures');
  render(<TeacherApplicationsPage />);
  await rows();
  fireEvent.click(screen.getByRole('button', { name: 'Acceptées' }));
  expect(window.location.search).toBe('?statut=accepted');
  fireEvent.change(screen.getByLabelText('Sujet'), { target: { value: ' PFE-2027-014 ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Filtrer' }));
  expect(window.location.search).toBe('?sujet=PFE-2027-014&statut=accepted');
  expect(window.location.pathname).toBe('/pfe/enseignant/candidatures');
});

async function rows() {
  const table = await screen.findByRole('table', { name: 'Candidatures reçues' });
  return within(table).getAllByRole('row').slice(1);
}

describe('candidatures reçues par l’enseignant', () => {
  it('affiche le titre et les candidatures reçues', async () => {
    render(<TeacherApplicationsPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Candidatures reçues');

    const [first, second, third] = await rows();
    expect(first?.textContent).toContain('Yacine Haddad');
    expect(first?.textContent).toContain('PFE-2027-014');
    expect(first?.textContent).toContain('21/01/2027');
    expect(first?.textContent).toContain('J’ai déjà travaillé avec Kafka.');
    expect(first?.textContent).toContain('En attente');
    expect(
      within(first as HTMLElement).getByRole('button', {
        name: 'Accepter la candidature de Yacine Haddad au sujet PFE-2027-014',
      }),
    ).toBeTruthy();
    expect(second?.textContent).toContain('Acceptée');
    expect(within(second as HTMLElement).queryByRole('button')).toBeNull();
    expect(third?.textContent).toContain('—');
    expect(third?.textContent).toContain('Refusée');
    expect(third?.textContent).toContain('Profil trop éloigné du sujet.');
    expect(api.listReceivedApplications).toHaveBeenCalledWith({});
    // Nombre visible de la liste : celui du lien « Candidatures reçues (N en attente) » une fois
    // la liste filtrée sur les candidatures en attente.
    expect(screen.getByText('3 candidatures')).toBeTruthy();
  });

  it('la cote du motif ne se coupe pas (M-1)', async () => {
    vi.mocked(api.listReceivedApplications).mockResolvedValue({
      data: [
        application({
          id: 14,
          status: 'withdrawn',
          rejectionReason: 'Affectation au sujet PFE-2027-002',
        }),
      ],
    });
    render(<TeacherApplicationsPage />);
    const [first] = await rows();
    const status = within(first as HTMLElement).getByText(/Motif/);
    expect([...status.querySelectorAll('.nobr')].map((element) => element.textContent)).toEqual([
      'PFE-2027-002',
    ]);
  });

  it('filtre sur le sujet donné par l’adresse', async () => {
    window.history.replaceState(null, '', '/pfe/enseignant/candidatures?sujet=PFE-2027-014');
    render(<TeacherApplicationsPage />);
    await rows();
    expect(api.listReceivedApplications).toHaveBeenCalledWith({ subjectRef: 'PFE-2027-014' });
    expect(api.listReceivedApplications).toHaveBeenCalledTimes(1);
    expect((screen.getByLabelText(/^Sujet/) as HTMLInputElement).value).toBe('PFE-2027-014');
    await screen.findByText(/1 place restante sur 2/);
  });

  it('filtre sur le statut donné par l’adresse (lien de l’accueil)', async () => {
    window.history.replaceState(null, '', '/pfe/enseignant/candidatures?statut=pending');
    render(<TeacherApplicationsPage />);
    await rows();
    expect(api.listReceivedApplications).toHaveBeenCalledWith({ status: 'pending' });
    expect(screen.getByRole('button', { name: 'En attente' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('filtre par sujet et par statut', async () => {
    render(<TeacherApplicationsPage />);
    await rows();
    fireEvent.change(screen.getByLabelText(/^Sujet/), { target: { value: ' PFE-2027-020 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Filtrer' }));
    await waitFor(() =>
      expect(api.listReceivedApplications).toHaveBeenLastCalledWith({
        subjectRef: 'PFE-2027-020',
      }),
    );

    const pendingFilter = screen.getByRole('button', { name: 'En attente' });
    fireEvent.click(pendingFilter);
    await waitFor(() =>
      expect(api.listReceivedApplications).toHaveBeenLastCalledWith({
        subjectRef: 'PFE-2027-020',
        status: 'pending',
      }),
    );
    expect(pendingFilter.getAttribute('aria-pressed')).toBe('true');
  });

  describe('acceptation', () => {
    it('affecte l’étudiant après confirmation', async () => {
      render(<TeacherApplicationsPage />);
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Accepter la candidature de Yacine Haddad au sujet PFE-2027-014',
        }),
      );
      const panel = await findAlert(
        'warning',
        'Affecter Yacine Haddad au sujet PFE-2027-014\u202f?',
      );
      expect(panel.textContent).toContain("C'est la dernière place");
      fireEvent.click(screen.getByRole('button', { name: 'Affecter Yacine Haddad' }));

      await findAlert('success', 'Yacine Haddad est affecté au sujet PFE-2027-014.');
      expect(api.acceptApplication).toHaveBeenCalledWith(11);
      await waitFor(() => expect(api.listReceivedApplications).toHaveBeenCalledTimes(2));
    });

    it('n’affecte personne si l’enseignant annule', async () => {
      render(<TeacherApplicationsPage />);
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Accepter la candidature de Yacine Haddad au sujet PFE-2027-014',
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
      expect(screen.queryByRole('button', { name: 'Affecter Yacine Haddad' })).toBeNull();
      expect(api.acceptApplication).not.toHaveBeenCalled();
    });

    it('affiche dans une alerte le refus de l’API', async () => {
      vi.mocked(api.acceptApplication).mockRejectedValue(
        apiError(409, 'PFE_ALREADY_ASSIGNED', 'Cet étudiant est déjà affecté à un sujet.'),
      );
      render(<TeacherApplicationsPage />);
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Accepter la candidature de Yacine Haddad au sujet PFE-2027-014',
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Affecter Yacine Haddad' }));
      const alert = await findAlert('error', 'Cet étudiant est déjà affecté à un sujet.');
      expect(alert.textContent).toContain('Yacine Haddad ne peut pas être affecté');
      // Focus sur le message du refus, dans le panneau (N-2).
      await waitFor(() => expect(document.activeElement).toBe(alert));
    });

    it('étudiant qui n’est plus en dernière année (409) : le message dans le panneau', async () => {
      vi.mocked(api.acceptApplication).mockRejectedValue(
        apiError(
          409,
          'RESOURCE_CONFLICT',
          "L'étudiant ne peut pas être affecté : le PFE est réservé aux étudiants de dernière année (3CS) inscrits cette année universitaire.",
        ),
      );
      render(<TeacherApplicationsPage />);
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Accepter la candidature de Yacine Haddad au sujet PFE-2027-014',
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Affecter Yacine Haddad' }));
      const alert = await findAlert(
        'error',
        "L'étudiant ne peut pas être affecté : le PFE est réservé aux étudiants de dernière année (3CS) inscrits cette année universitaire.",
      );
      const panel = screen.getByRole('group', {
        name: 'Affecter Yacine Haddad au sujet PFE-2027-014\u202f?',
      });
      expect(panel.contains(alert)).toBe(true);
      await waitFor(() => expect(document.activeElement).toBe(alert));
    });

    it('référentiel injoignable (503) : le message dans le panneau', async () => {
      vi.mocked(api.acceptApplication).mockRejectedValue(
        apiError(503, 'SERVICE_UNAVAILABLE', 'Le référentiel ne répond pas. Réessayez plus tard.'),
      );
      render(<TeacherApplicationsPage />);
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Accepter la candidature de Yacine Haddad au sujet PFE-2027-014',
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Affecter Yacine Haddad' }));
      const alert = await findAlert('error', 'Le référentiel ne répond pas. Réessayez plus tard.');
      expect(
        screen
          .getByRole('group', { name: 'Affecter Yacine Haddad au sujet PFE-2027-014\u202f?' })
          .contains(alert),
      ).toBe(true);
      await waitFor(() => expect(document.activeElement).toBe(alert));
    });

    it('le focus entre dans le panneau à l’ouverture et revient au bouton à l’annulation', async () => {
      render(<TeacherApplicationsPage />);
      const trigger = await screen.findByRole('button', {
        name: 'Accepter la candidature de Yacine Haddad au sujet PFE-2027-014',
      });
      trigger.focus();
      fireEvent.click(trigger);
      const panel = screen.getByRole('group', {
        name: 'Affecter Yacine Haddad au sujet PFE-2027-014\u202f?',
      });
      expect(document.activeElement).toBe(panel);
      fireEvent.click(within(panel).getByRole('button', { name: 'Annuler' }));
      expect(document.activeElement).toBe(trigger);
    });

    it('après l’affectation, le focus va au message de confirmation', async () => {
      render(<TeacherApplicationsPage />);
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Accepter la candidature de Yacine Haddad au sujet PFE-2027-014',
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Affecter Yacine Haddad' }));
      const done = await findAlert('success', 'Yacine Haddad est affecté au sujet PFE-2027-014.');
      await waitFor(() => {
        expect(document.activeElement).not.toBe(document.body);
        expect(document.activeElement?.contains(done)).toBe(true);
      });
    });

    it('ne propose pas d’accepter sur un sujet sans place', async () => {
      vi.mocked(api.listReceivedApplications).mockResolvedValue({
        data: [application({ subject: subjectSummary({ status: 'closed', placesLeft: 0 }) })],
      });
      render(<TeacherApplicationsPage />);
      const [first] = await rows();
      expect(within(first as HTMLElement).queryByRole('button', { name: /^Accepter/ })).toBeNull();
      expect(
        within(first as HTMLElement).getByRole('button', {
          name: 'Refuser la candidature de Yacine Haddad au sujet PFE-2027-014',
        }),
      ).toBeTruthy();
    });
  });

  describe('changement de candidature pendant une décision', () => {
    const other = application({
      id: 14,
      student: { id: 'etu-0046', firstName: 'Karim', lastName: 'Benali' },
    });

    beforeEach(() => {
      vi.mocked(api.listReceivedApplications).mockResolvedValue({ data: [pending, other] });
    });

    it('ne reporte pas le message saisi pour un autre étudiant', async () => {
      render(<TeacherApplicationsPage />);
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Refuser la candidature de Yacine Haddad au sujet PFE-2027-014',
        }),
      );
      fireEvent.change(screen.getByLabelText(/^Message à l'étudiant/), {
        target: { value: 'Message pour Yacine.' },
      });
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Refuser la candidature de Karim Benali au sujet PFE-2027-014',
        }),
      );

      expect(
        screen.getByRole('heading', {
          name: 'Refuser la candidature de Karim Benali au sujet PFE-2027-014',
        }),
      ).toBeTruthy();
      expect((screen.getByLabelText(/^Message à l'étudiant/) as HTMLInputElement).value).toBe('');
      fireEvent.click(screen.getByRole('button', { name: 'Refuser la candidature' }));
      await findAlert(
        'success',
        'La candidature de Karim Benali au sujet PFE-2027-014 est refusée.',
      );
      expect(api.rejectApplication).toHaveBeenCalledTimes(1);
      expect(api.rejectApplication).toHaveBeenCalledWith(14, {});
    });

    it('n’attribue pas l’échec d’une acceptation à un autre étudiant', async () => {
      vi.mocked(api.acceptApplication).mockRejectedValueOnce(
        apiError(409, 'PFE_ALREADY_ASSIGNED', 'Cet étudiant est déjà affecté à un sujet.'),
      );
      render(<TeacherApplicationsPage />);
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Accepter la candidature de Yacine Haddad au sujet PFE-2027-014',
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Affecter Yacine Haddad' }));
      await findAlert('error', 'Yacine Haddad ne peut pas être affecté');

      fireEvent.click(
        screen.getByRole('button', {
          name: 'Accepter la candidature de Karim Benali au sujet PFE-2027-014',
        }),
      );
      await findAlert('warning', 'Affecter Karim Benali au sujet PFE-2027-014\u202f?');
      expect(document.querySelector('[data-tone="error"]')).toBeNull();
      expect(screen.queryByText(/ne peut pas être affecté/)).toBeNull();
    });
  });

  it('nomme chaque bouton par l’étudiant et la cote du sujet (N-5)', async () => {
    vi.mocked(api.listReceivedApplications).mockResolvedValue({
      data: [pending, application({ id: 15, subject: subjectSummary({ ref: 'PFE-2027-016' }) })],
    });
    render(<TeacherApplicationsPage />);
    await rows();
    for (const ref of ['PFE-2027-014', 'PFE-2027-016']) {
      expect(
        screen.getByRole('button', {
          name: `Accepter la candidature de Yacine Haddad au sujet ${ref}`,
        }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', {
          name: `Refuser la candidature de Yacine Haddad au sujet ${ref}`,
        }),
      ).toBeTruthy();
    }
  });

  describe('refus', () => {
    it('refuse la candidature avec un message', async () => {
      render(<TeacherApplicationsPage />);
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Refuser la candidature de Yacine Haddad au sujet PFE-2027-014',
        }),
      );
      fireEvent.change(screen.getByLabelText(/^Message à l'étudiant/), {
        target: { value: ' Le sujet demande de l’électronique. ' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Refuser la candidature' }));

      await findAlert(
        'success',
        'La candidature de Yacine Haddad au sujet PFE-2027-014 est refusée.',
      );
      expect(api.rejectApplication).toHaveBeenCalledWith(11, {
        reason: 'Le sujet demande de l’électronique.',
      });
      await waitFor(() => expect(api.listReceivedApplications).toHaveBeenCalledTimes(2));
    });

    it('nomme le sujet dans le titre, le formulaire et la confirmation (N3-3)', async () => {
      vi.mocked(api.listReceivedApplications).mockResolvedValue({
        data: [pending, application({ id: 15, subject: subjectSummary({ ref: 'PFE-2027-016' }) })],
      });
      render(<TeacherApplicationsPage />);
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Refuser la candidature de Yacine Haddad au sujet PFE-2027-016',
        }),
      );
      const name = 'Refuser la candidature de Yacine Haddad au sujet PFE-2027-016';
      const form = screen.getByRole('form', { name });
      const heading = within(form).getByRole('heading', { name });
      // La cote ne se coupe pas (UI-5).
      expect([...heading.querySelectorAll('.nobr')].map((ref) => ref.textContent)).toEqual([
        'PFE-2027-016',
      ]);
      fireEvent.click(screen.getByRole('button', { name: 'Refuser la candidature' }));
      const done = await findAlert(
        'success',
        "La candidature de Yacine Haddad au sujet PFE-2027-016 est refusée. L'étudiant est prévenu par un avis.",
      );
      expect([...done.querySelectorAll('.nobr')].map((ref) => ref.textContent)).toEqual([
        'PFE-2027-016',
      ]);
      expect(api.rejectApplication).toHaveBeenCalledWith(15, {});
    });

    it('le focus va au titre du formulaire, et revient au bouton à l’annulation', async () => {
      render(<TeacherApplicationsPage />);
      const trigger = await screen.findByRole('button', {
        name: 'Refuser la candidature de Yacine Haddad au sujet PFE-2027-014',
      });
      trigger.focus();
      fireEvent.click(trigger);
      expect(document.activeElement).toBe(
        screen.getByRole('heading', {
          name: 'Refuser la candidature de Yacine Haddad au sujet PFE-2027-014',
        }),
      );
      expect(screen.getByLabelText(/^Message à l'étudiant/).tagName).toBe('TEXTAREA');
      fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
      expect(document.activeElement).toBe(trigger);
    });

    it('affiche sous le champ l’erreur VALIDATION_FAILED du message', async () => {
      vi.mocked(api.rejectApplication).mockRejectedValue(
        validationError([{ path: 'reason', message: 'Le motif fait 500 caractères au maximum.' }]),
      );
      render(<TeacherApplicationsPage />);
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Refuser la candidature de Yacine Haddad au sujet PFE-2027-014',
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Refuser la candidature' }));

      await screen.findByText('Le motif fait 500 caractères au maximum.');
      expect(screen.getByLabelText(/^Message à l'étudiant/).getAttribute('aria-invalid')).toBe(
        'true',
      );
      expect(document.querySelector('[data-tone="error"]')).toBeNull();
      expect(api.rejectApplication).toHaveBeenCalledWith(11, {});
      // Focus sur le champ en erreur (N-2).
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByLabelText(/^Message à l'étudiant/)),
      );
    });

    it('refus de l’API au refus d’une candidature : focus sur le message (N-2)', async () => {
      vi.mocked(api.rejectApplication).mockRejectedValue(
        apiError(409, 'RESOURCE_CONFLICT', 'La candidature est déjà traitée.'),
      );
      render(<TeacherApplicationsPage />);
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Refuser la candidature de Yacine Haddad au sujet PFE-2027-014',
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Refuser la candidature' }));
      const refused = await findAlert('error', 'La candidature est déjà traitée.');
      await waitFor(() => expect(document.activeElement).toBe(refused));
    });
  });

  it('affiche sous le filtre l’erreur VALIDATION_FAILED du sujet', async () => {
    vi.mocked(api.listReceivedApplications).mockRejectedValue(
      validationError([
        { path: 'query.subjectRef', message: 'La cote du sujet fait 30 caractères au maximum.' },
      ]),
    );
    render(<TeacherApplicationsPage />);
    await screen.findByText('La cote du sujet fait 30 caractères au maximum.');
    expect(screen.getByLabelText(/^Sujet/).getAttribute('aria-invalid')).toBe('true');
    expect(document.querySelector('[data-tone="error"]')).toBeNull();
  });

  it('dit quand aucun sujet n’est encore publié', async () => {
    vi.mocked(api.listMySubjects).mockResolvedValue({
      data: [subjectSummary({ status: 'submitted' })],
    });
    vi.mocked(api.listReceivedApplications).mockResolvedValue({ data: [] });
    render(<TeacherApplicationsPage />);
    const alert = await findAlert('info', "Aucun de vos sujets n'est encore publié");
    expect(within(alert).getByRole('link', { name: 'Voir mes sujets' }).getAttribute('href')).toBe(
      '/pfe/enseignant/sujets',
    );
  });

  it('affiche l’erreur de l’API dans une alerte', async () => {
    vi.mocked(api.listReceivedApplications).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Le service PFE est momentanément indisponible.'),
    );
    render(<TeacherApplicationsPage />);
    await findAlert('error', 'Le service PFE est momentanément indisponible.');
  });
});
