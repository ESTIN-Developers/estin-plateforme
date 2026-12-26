import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../api';
import { navigateTo } from '../../navigation';
import { apiError, defense, findAlert, findFieldError, teacher } from '../../testing/fixtures';
import { TeacherJuriesPage } from './juries-page';

vi.mock('../../api');
vi.mock('../../navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../navigation')>()),
  navigateTo: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(navigateTo).mockReset();
  vi.mocked(api.listMyJuries).mockResolvedValue({
    data: [
      defense(),
      defense({
        ref: 'S-0413',
        student: { id: 'etu-0044', firstName: null, lastName: null },
        start: '2027-06-16T08:00:00Z',
        end: '2027-06-16T09:00:00Z',
        myRole: 'examiner',
        jury: [{ ...teacher, role: 'examiner' }],
        status: 'report-filed',
      }),
    ],
  });
});

describe('jurys de l’enseignant', () => {
  it('affiche le titre et les soutenances où l’enseignant siège', async () => {
    render(<TeacherJuriesPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Mes jurys');

    const table = await screen.findByRole('table', { name: 'Mes jurys' });
    const [first, second] = within(table).getAllByRole('row').slice(1);
    expect(first?.textContent).toContain('15/06/2026');
    expect(first?.textContent).toContain('09:00 à 10:00');
    expect(first?.textContent).toContain('Salle C101');
    expect(first?.textContent).toContain('Président');
    expect(first?.textContent).toContain('Nadia Ouali, —, Samia Belkacem');
    expect(first?.textContent).toContain('Rapport à déposer par vous');
    expect(
      within(first as HTMLElement)
        .getByRole('link', { name: 'Yacine Haddad' })
        .getAttribute('href'),
    ).toBe('/pfe/enseignant/jurys/S-0412');

    expect(second?.textContent).toContain('Examinateur');
    expect(second?.textContent).toContain('Rapport déposé');
    expect(
      within(second as HTMLElement).getByRole('link', { name: 'Soutenance S-0413' }).textContent,
    ).toBe('—');
  });

  it('ouvre une soutenance par sa cote', async () => {
    render(<TeacherJuriesPage />);
    await screen.findByRole('table', { name: 'Mes jurys' });
    fireEvent.change(screen.getByLabelText(/^Cote de la soutenance/), {
      target: { value: ' S-0301 ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir la soutenance' }));
    expect(navigateTo).toHaveBeenCalledWith('/pfe/enseignant/jurys/S-0301');
  });

  it('demande une cote valide avant d’ouvrir une soutenance', async () => {
    render(<TeacherJuriesPage />);
    const field = screen.getByLabelText(/^Cote de la soutenance/);
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir la soutenance' }));
    await findFieldError('Saisissez la cote de la soutenance, par exemple S-0412.');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    // Focus sur le champ refusé (N-2).
    expect(document.activeElement).toBe(field);

    fireEvent.change(field, { target: { value: 'S-'.padEnd(21, '9') } });
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir la soutenance' }));
    await screen.findByText('La cote fait 20 caractères au maximum.');
    expect(navigateTo).not.toHaveBeenCalled();
  });

  it('dit quand l’enseignant ne siège à aucun jury', async () => {
    vi.mocked(api.listMyJuries).mockResolvedValue({ data: [] });
    render(<TeacherJuriesPage />);
    const table = await screen.findByRole('table', { name: 'Mes jurys' });
    expect(table.textContent).toContain("Vous n'êtes membre d'aucun jury de la campagne en cours.");
  });

  it('affiche l’erreur de l’API dans une alerte et garde l’accès par cote', async () => {
    vi.mocked(api.listMyJuries).mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'Le service PFE est momentanément indisponible.'),
    );
    render(<TeacherJuriesPage />);
    await findAlert('error', 'Le service PFE est momentanément indisponible.');
    expect(screen.getByLabelText(/^Cote de la soutenance/)).toBeTruthy();
  });
});
