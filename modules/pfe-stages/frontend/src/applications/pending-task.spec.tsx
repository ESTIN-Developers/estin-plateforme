import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { application } from '../testing/application';
import { fakeApi } from '../testing/fake-api';
import { PendingApplicationsTask } from './pending-task';

const ROUTE = 'GET /api/v1/pfe-stages/applications?status=pending';

describe('accueil : candidatures à examiner', () => {
  it('annonce le nombre en attente et mène à la page', async () => {
    fakeApi({ [ROUTE]: { items: [application(), application({ id: 'b' })] } });
    render(<PendingApplicationsTask />);
    expect(await screen.findByText('2 candidatures attendent votre décision.')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Examiner les candidatures' }).getAttribute('href'),
    ).toBe('/pfe-stages/candidatures');
  });

  it('n’affiche rien quand aucune n’attend', async () => {
    const calls = fakeApi({ [ROUTE]: { items: [] } });
    const { container } = render(<PendingApplicationsTask />);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(container.textContent).toBe('');
  });
});
