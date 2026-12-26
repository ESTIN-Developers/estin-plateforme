import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChecksTable } from './checks-table';

describe('tableau des contrôles', () => {
  it('la cote d’un message de contrôle ne se coupe pas (M-1)', () => {
    const { container } = render(
      <ChecksTable
        caption="Contrôles"
        checks={[
          {
            code: 'SUBJECTS_FULL',
            ok: false,
            message: 'Le sujet PFE-2027-003 est complet.',
          },
        ]}
        labels={{ SUBJECTS_FULL: 'Sujets complets' }}
      />,
    );
    expect(screen.getByRole('cell', { name: /Le sujet PFE-2027-003 est complet\./ })).toBeTruthy();
    expect([...container.querySelectorAll('.nobr')].map((element) => element.textContent)).toEqual([
      'PFE-2027-003',
    ]);
  });
});
