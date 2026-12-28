import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '../lib/session';
import { apiFailure, fakeApi, OFFICE, signedIn, STUDENT, TEACHER } from '../testing/fake-api';
import { assignment } from '../testing/application';
import { internship } from '../testing/internship';
import { InternshipListPage } from './internship-list-page';

const API = '/api/v1/pfe-stages';

function open(session: Session, routes: Record<string, unknown>) {
  const calls = fakeApi({ ...signedIn(session), ...routes });
  render(<InternshipListPage />);
  return calls;
}

const student = (assigned: unknown[], declared: unknown[]) =>
  open(STUDENT, {
    [`GET ${API}/assignments`]: { items: assigned },
    [`GET ${API}/internships`]: { items: declared },
  });

const rows = () => screen.getAllByRole('row').slice(1);
const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T10:00:00Z') });
});
afterEach(() => vi.useRealTimers());

describe('stages : étudiant', () => {
  it('propose de déclarer à un étudiant affecté qui n’a pas de déclaration en cours', async () => {
    student([assignment()], [internship({ status: 'rejected' })]);
    const link = await screen.findByRole('link', { name: 'Déclarer mon stage' });
    expect(link.getAttribute('href')).toBe('/pfe-stages/stages/nouveau');
    expect(within(rows()[0] as HTMLElement).getByText('Refusée')).toBeTruthy();
    expect(screen.getByText('Du 01/02/2027 au 31/05/2027')).toBeTruthy();
  });

  it('dit que la déclaration s’ouvre après l’affectation', async () => {
    student([assignment({ status: 'cancelled' })], []);
    expect(await screen.findByText(/une fois que vous êtes affecté/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voir les sujets' })).toBeTruthy();
    expect(screen.getByText('Vous n’avez déclaré aucun stage.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Déclarer mon stage' })).toBeNull();
  });

  it.each([
    ['submitted', /attend déjà la décision de la scolarité/],
    ['approved', /un seul stage/],
  ] as const)('dit pourquoi une déclaration « %s » en empêche une autre', async (status, why) => {
    student([assignment()], [internship({ status })]);
    expect(await screen.findByText(why)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voir la déclaration' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Déclarer mon stage' })).toBeNull();
  });

  it('affiche l’échec de la lecture et propose de réessayer', async () => {
    open(STUDENT, {
      [`GET ${API}/assignments`]: apiFailure(503, 'SERVICE_UNAVAILABLE', 'Service indisponible.'),
    });
    expect(await screen.findByText('Service indisponible.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Déclarer mon stage' })).toBeNull();
  });
});

describe('stages : enseignant', () => {
  it('liste les stages des PFE encadrés, sans aucune action', async () => {
    open(TEACHER, {
      [`GET ${API}/internships`]: { items: [internship()] },
      'GET /api/v1/core-data/students?ids=etu-0083&pageSize=100': {
        data: [{ id: 'etu-0083', firstName: 'Karim', lastName: 'Ouali' }],
      },
    });
    expect(await screen.findByText('Karim Ouali')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Soummam Logistique' });
    expect(link.getAttribute('href')).toBe(`/pfe-stages/stages/${internship().id}`);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('dit que rien n’est déclaré', async () => {
    open(TEACHER, { [`GET ${API}/internships`]: { items: [] } });
    expect(await screen.findByText(/^Aucune déclaration : les stages/)).toBeTruthy();
  });
});

describe('stages : scolarité', () => {
  const declarations = [
    internship({ id: 'a', organizationName: 'Attente' }),
    internship({
      id: 'b',
      organizationName: 'Validée SARL',
      organizationCountry: 'FR',
      status: 'approved',
    }),
    internship({ id: 'c', organizationName: 'Ancienne', academicYear: '2025-2026' }),
  ];
  const organizations = () => rows().map((row) => within(row).getAllByRole('cell')[1]?.textContent);
  const office = (items: unknown[]) =>
    open(OFFICE, { [`GET ${API}/internships?academicYear=all`]: { items } });

  it('montre l’année en cours dans l’ordre de l’API, avec le pays et la convention', async () => {
    office(declarations);
    await screen.findByRole('link', { name: 'Attente' });
    expect(organizations()).toEqual(['Attente', 'Validée SARL']);
    expect(screen.getByText('France')).toBeTruthy();
    const print = screen.getByRole('link', { name: 'Imprimer' });
    expect(print.getAttribute('href')).toBe('/pfe-stages/stages/b/convention');
  });

  it('filtre par année et par état, avec le nombre par état', async () => {
    office(declarations);
    await screen.findByRole('link', { name: 'Attente' });
    expect(screen.getByRole('option', { name: 'Validée (1)' })).toBeTruthy();
    choose('État', 'approved');
    expect(organizations()).toEqual(['Validée SARL']);
    choose('Année universitaire', '2025-2026');
    expect(screen.getByText(/Aucune déclaration dans cet état/)).toBeTruthy();
    choose('État', '');
    expect(organizations()).toEqual(['Ancienne']);
    choose('Année universitaire', '');
    expect(organizations()).toEqual(['Attente', 'Validée SARL', 'Ancienne']);
  });

  it('garde l’année en cours quand elle est vide', async () => {
    office([]);
    expect(await screen.findByText(/^Aucune déclaration : les étudiants/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLSelectElement>('Année universitaire').value).toBe('2026-2027');
  });
});
