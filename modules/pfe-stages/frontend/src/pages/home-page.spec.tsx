import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { fakeApi, OFFICE, signedIn, STUDENT, TEACHER } from '../testing/fake-api';
import { subject } from '../testing/subject';
import { HomePage } from './home-page';

const list = {
  items: [
    subject({ id: 'a', status: 'draft' }),
    subject({ id: 'b', status: 'changes_requested' }),
    subject({ id: 'c', status: 'submitted' }),
  ],
};

describe('accueil du module', () => {
  it('étudiant : invite à parcourir les sujets, sans lire la liste des sujets', async () => {
    const calls = fakeApi(signedIn(STUDENT));
    render(<HomePage />);
    expect(await screen.findByRole('link', { name: 'Voir les sujets' })).toBeTruthy();
    expect(calls.map((call) => call.route)).not.toContain('GET /api/v1/pfe-stages/subjects');
  });

  it('enseignant : ce qu’il reste à faire et son quota', async () => {
    fakeApi({
      ...signedIn(TEACHER, 2),
      'GET /api/v1/pfe-stages/subjects': list,
      'GET /api/v1/pfe-stages/subjects/quota': { academicYear: '2026-2027', used: 2, limit: 3 },
    });
    render(<HomePage />);
    expect(await screen.findByText('1 sujet à corriger puis soumettre à nouveau.')).toBeTruthy();
    expect(screen.getByText('1 brouillon à terminer et soumettre.')).toBeTruthy();
    expect(screen.getByText('1 sujet en attente de la scolarité.')).toBeTruthy();
    expect(screen.getByText('Sujets soumis cette année : 2 sur 3.')).toBeTruthy();
    expect(await screen.findByRole('link', { name: '2 avis non lus' })).toBeTruthy();
  });

  it('scolarité : nombre de sujets à décider', async () => {
    fakeApi({ ...signedIn(OFFICE), 'GET /api/v1/pfe-stages/subjects': list });
    render(<HomePage />);
    expect(await screen.findByText('Sujets en attente de votre décision : 1.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Examiner les sujets' })).toBeTruthy();
  });
});
