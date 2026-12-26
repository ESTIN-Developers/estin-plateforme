import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiFailure, fakeApi, OFFICE, signedIn, STUDENT } from '../testing/fake-api';
import { SubjectWatchPage } from './subject-watch-page';
import type { WatchedSubject } from './types';

const LIST = 'GET /api/v1/pfe-stages/subject-watch';

const watched = (changes: Partial<WatchedSubject>): WatchedSubject => ({
  subjectId: 'a',
  title: 'Vision',
  supervisorId: 'ens-0010',
  domain: 'ai',
  specialties: ['ai_data_science'],
  status: 'approved',
  capacity: 2,
  applications: 0,
  pendingApplications: 0,
  assigned: 0,
  ...changes,
});

const items = [
  watched({}),
  watched({ subjectId: 'b', title: 'Réseaux', applications: 3, pendingApplications: 2 }),
  watched({
    subjectId: 'c',
    title: 'Pare-feu',
    applications: 1,
    assigned: 1,
    specialties: ['cybersecurity'],
  }),
];

const titles = () =>
  within(screen.getByRole('table'))
    .queryAllByRole('link')
    .map((link) => link.textContent);
const select = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('sujets à surveiller', () => {
  it('réservés à la scolarité', async () => {
    fakeApi(signedIn(STUDENT));
    render(<SubjectWatchPage />);
    expect(await screen.findByText('Accès réservé')).toBeTruthy();
  });

  it('isole les sujets sans candidature ou sans affectation, par spécialité', async () => {
    fakeApi({ ...signedIn(OFFICE), [LIST]: { items } });
    render(<SubjectWatchPage />);
    await screen.findByRole('table');
    expect(screen.getByText('3, dont 2 en attente')).toBeTruthy();
    select('Afficher', 'no_application');
    expect(titles()).toEqual(['Vision']);
    select('Afficher', 'no_assignment');
    expect(titles()).toEqual(['Vision', 'Réseaux']);
    select('Spécialité', 'cybersecurity');
    expect(screen.getByText('Aucun sujet ne correspond à ces filtres.')).toBeTruthy();
  });

  it('dit l’échec de la lecture', async () => {
    fakeApi({ ...signedIn(OFFICE), [LIST]: apiFailure(503, 'SERVICE_UNAVAILABLE', 'En panne.') });
    render(<SubjectWatchPage />);
    expect(await screen.findByText('En panne.')).toBeTruthy();
  });
});
