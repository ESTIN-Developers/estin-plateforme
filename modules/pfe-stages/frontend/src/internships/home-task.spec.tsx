import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { fakeApi } from '../testing/fake-api';
import { internship } from '../testing/internship';
import { PendingInternships } from './home-task';

const ROUTE = 'GET /api/v1/pfe-stages/internships?status=submitted';

describe('accueil : déclarations de stage à décider', () => {
  it('en donne le nombre à la scolarité', async () => {
    fakeApi({ [ROUTE]: { items: [internship(), internship({ id: 'b' })] } });
    render(<PendingInternships />);
    expect(await screen.findByText(/en attente de votre décision : 2\./)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Examiner les déclarations' })).toBeTruthy();
  });

  it('n’affiche rien quand aucune n’attend', async () => {
    fakeApi({ [ROUTE]: { items: [] } });
    const { container } = render(<PendingInternships />);
    await waitFor(() => expect(container.textContent).toBe(''));
  });
});
