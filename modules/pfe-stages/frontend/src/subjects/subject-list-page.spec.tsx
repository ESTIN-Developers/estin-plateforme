import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { openPage } from '../lib/paths';
import { fakeApi, OFFICE, signedIn, STUDENT, TEACHER } from '../testing/fake-api';
import { subject } from '../testing/subject';
import { filterSubjects } from './catalogue';
import { SubjectListPage } from './subject-list-page';

vi.mock('../lib/paths', async (original) => ({
  ...(await original<typeof import('../lib/paths')>()),
  openPage: vi.fn(),
}));

const select = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const titles = () =>
  within(screen.getByRole('table'))
    .queryAllByRole('link')
    .map((link) => link.textContent);

describe('filtres du catalogue', () => {
  const list = [
    subject({ id: 'a', title: 'Sécurité des réseaux', technologies: ['Python'] }),
    subject({
      id: 'b',
      title: 'Vision',
      domain: 'ai',
      technologies: ['PyTorch'],
      supervisorId: 'ens-0009',
    }),
  ];
  const none = { search: '', domain: '', technology: '', supervisorId: '' };

  it.each([
    [{ search: 'SECURITE' }, ['a']],
    [{ domain: 'ai' }, ['b']],
    [{ technology: 'python' }, ['a']],
    [{ supervisorId: 'ens-0009' }, ['b']],
    [{ search: 'vision', domain: 'cybersecurity' }, []],
  ])('retient %o', (filters, ids) => {
    expect(filterSubjects(list, { ...none, ...filters }).map((s) => s.id)).toEqual(ids);
  });
});

describe('liste des sujets selon le rôle', () => {
  it('étudiant : catalogue filtrable, sans lecture des étudiants ni création', async () => {
    fakeApi({
      ...signedIn(STUDENT),
      'GET /api/v1/pfe-stages/subjects': {
        items: [
          subject({ id: 'a', title: 'Intrusions', status: 'approved' }),
          subject({ id: 'b', title: 'Vision', status: 'closed', domain: 'ai' }),
        ],
      },
    });
    render(<SubjectListPage />);
    await screen.findByText('2 sujets');
    expect(screen.queryByRole('link', { name: 'Nouveau sujet' })).toBeNull();
    select('Domaine', 'ai');
    expect(titles()).toEqual(['Vision']);
    expect(screen.getByRole('table').textContent).toContain('Complet');
    select('Rechercher', 'absent');
    expect(screen.getByText(/Aucun sujet ne correspond/)).toBeTruthy();
  });

  it('enseignant : quota, année en cours, et réutilisation d’une année précédente', async () => {
    const calls = fakeApi({
      ...signedIn(TEACHER),
      'GET /api/v1/pfe-stages/subjects?academicYear=all': {
        items: [
          subject({ id: 'a', title: 'Cette année' }),
          subject({ id: 'b', title: 'L’an dernier', academicYear: '2025-2026' }),
        ],
      },
      'GET /api/v1/pfe-stages/subjects/quota': { academicYear: '2026-2027', used: 3, limit: 3 },
      'POST /api/v1/pfe-stages/subjects/b/reuse': subject({ id: 'c' }),
    });
    render(<SubjectListPage />);
    await screen.findByRole('table');
    expect(screen.getByText(/3 sur 3\. La limite est atteinte/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Nouveau sujet' }).getAttribute('href')).toBe(
      '/pfe-stages/sujets/nouveau',
    );
    expect(titles()).toEqual(['Cette année']);
    expect(screen.queryByRole('button', { name: /Réutiliser/ })).toBeNull();

    select('Année universitaire', '2025-2026');
    expect(titles()).toEqual(['L’an dernier']);
    fireEvent.click(screen.getByRole('button', { name: 'Réutiliser « L’an dernier »' }));
    await waitFor(() => expect(openPage).toHaveBeenCalledWith('/sujets/c/modifier'));
    expect(calls.map((c) => c.route)).toContain('POST /api/v1/pfe-stages/subjects/b/reuse');
  });

  it('scolarité : file à traiter dans l’ordre d’arrivée, brouillons jamais montrés', async () => {
    fakeApi({
      ...signedIn(OFFICE),
      'GET /api/v1/pfe-stages/subjects': {
        items: [
          subject({
            id: 'a',
            title: 'Récent',
            status: 'submitted',
            submittedAt: '2026-11-02T08:00:00.000Z',
          }),
          subject({
            id: 'b',
            title: 'Ancien',
            status: 'in_review',
            submittedAt: '2026-11-01T08:00:00.000Z',
          }),
          subject({
            id: 'c',
            title: 'Publié',
            status: 'approved',
            specialties: ['ai_data_science'],
          }),
          subject({ id: 'd', title: 'Brouillon', status: 'draft' }),
        ],
      },
    });
    render(<SubjectListPage />);
    await screen.findByRole('table');
    expect(titles()).toEqual(['Ancien', 'Récent']);
    expect(screen.getByRole('option', { name: 'Tous (3)' })).toBeTruthy();
    select('Spécialité', 'ai_data_science');
    select('Afficher', 'approved');
    expect(titles()).toEqual(['Publié']);
    select('Afficher', 'pending');
    expect(screen.getByText(/Rien à traiter/)).toBeTruthy();
  });
});
