import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { projectDocument } from '../testing/fixtures';
import { DocumentsTable } from './documents-table';

vi.mock('../api');

describe('pièces du dossier', () => {
  it('le nom de fichier peut passer à la ligne, mais seulement après un soulignement (N-6)', () => {
    render(
      <DocumentsTable
        documents={[projectDocument({ id: 31, fileName: 'PFE-2027-014_rapport-plagiat_v1.pdf' })]}
      />,
    );
    const cell = screen.getByRole('cell', { name: 'PFE-2027-014_rapport-plagiat_v1.pdf' });
    // La colonne n'est plus d'un seul tenant : à 1280 px, le tableau tient sans défiler.
    expect(cell.classList.contains('nowrap')).toBe(false);
    expect(cell.textContent).toBe('PFE-2027-014_rapport-plagiat_v1.pdf');
    // Points de coupure : après chaque « _ », jamais dans la cote ni dans un mot à tiret.
    expect([...cell.querySelectorAll('.nobr')].map((part) => part.textContent)).toEqual([
      'PFE-2027-014_',
      'rapport-plagiat_',
      'v1.pdf',
    ]);
    expect(cell.querySelectorAll('wbr')).toHaveLength(2);
  });
});
