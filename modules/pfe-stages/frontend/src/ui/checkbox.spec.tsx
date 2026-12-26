import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CheckboxGroup } from './checkbox';

const options = [
  { value: 'a', label: 'Premier' },
  { value: 'b', label: 'Second' },
];

describe('CheckboxGroup', () => {
  it('rend les choix dans l’ordre des options, quel que soit l’ordre des clics', () => {
    const onChange = vi.fn();
    render(
      <CheckboxGroup label="Choix" name="c" options={options} value={['b']} onChange={onChange} />,
    );
    fireEvent.click(screen.getByLabelText('Premier'));
    expect(onChange).toHaveBeenCalledWith(['a', 'b']);
    fireEvent.click(screen.getByLabelText('Second'));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('annonce l’erreur et marque les cases', () => {
    render(
      <CheckboxGroup
        label="Choix"
        name="c"
        error="Choisissez-en un."
        options={options}
        value={[]}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('Choisissez-en un.');
    expect(screen.getByLabelText('Premier').getAttribute('aria-invalid')).toBe('true');
  });
});
