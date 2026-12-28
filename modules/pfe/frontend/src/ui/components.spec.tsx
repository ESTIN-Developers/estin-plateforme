import { createRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Alert, Button, DataTable, FilterGroup, TextField, keepRefs } from './index';

const refs = (root: Element) => [...root.querySelectorAll('.nobr')].map((e) => e.textContent);

describe('couche au-dessus du design system de la coque', () => {
  it('Alert : celle de la coque ; focalisable par programme seulement avec une référence', () => {
    const ref = createRef<HTMLDivElement>();
    const { container } = render(
      <>
        <Alert tone="error" title="Refus" ref={ref}>
          Sujet PFE-2027-014 complet.
        </Alert>
        <Alert>Information</Alert>
      </>,
    );
    expect(screen.getByRole('alert').className).toBe('ds-alert ds-alert--error');
    expect(refs(container)).toEqual(['PFE-2027-014']);
    ref.current?.focus();
    expect(document.activeElement).toBe(ref.current);
    expect(ref.current?.tabIndex).toBe(-1);
    expect(screen.getByRole('status').parentElement?.hasAttribute('tabindex')).toBe(false);
  });

  it('Button : celui de la coque ; reprend le focus après un chargement, et accepte une référence', () => {
    const ref = createRef<HTMLButtonElement>();
    const button = (loading: boolean) => (
      <Button ref={ref} loading={loading}>
        Envoyer
      </Button>
    );
    const { rerender } = render(button(false));
    expect(ref.current?.className).toContain('ds-button--primary');
    ref.current?.focus();
    rerender(button(true));
    expect(ref.current?.disabled).toBe(true);
    ref.current?.blur();
    rerender(button(false));
    expect(document.activeElement).toBe(ref.current);
  });

  it('DataTable : celui de la coque ; cotes d’un seul tenant, première colonne en gras', () => {
    const { container } = render(
      <DataTable
        caption="Dossier"
        rowHeaders
        columns={[
          { key: 'name', header: 'Rubrique' },
          { key: 'value', header: 'Détail' },
          { key: 'state', header: 'État', nowrap: true },
        ]}
        rows={[{ name: 'Sujet', value: 'PFE-2027-002 · etu-0084', state: 'En attente' }]}
        getRowKey={(row) => row.name}
      />,
    );
    expect(container.querySelector('table')?.className).toBe('ds-table');
    expect(container.querySelector('td strong')?.textContent).toBe('Sujet');
    expect(refs(container)).toEqual(['PFE-2027-002', 'etu-0084']);
    expect(screen.getByText('En attente').style.whiteSpace).toBe('nowrap');
  });

  it('FilterGroup : un groupe nommé, un seul bouton enfoncé', () => {
    const onChange = vi.fn();
    render(
      <FilterGroup
        label="Statut"
        value="a"
        onChange={onChange}
        options={[
          { value: 'a', label: 'Tous' },
          { value: 'b', label: 'Validés' },
        ]}
      />,
    );
    expect(screen.getByRole('group', { name: 'Statut' })).toBeTruthy();
    expect(screen.getByRole('button', { pressed: true }).textContent).toBe('Tous');
    fireEvent.click(screen.getByRole('button', { name: 'Validés' }));
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('TextField : champ de la coque ; zone de texte, case et compteur reliés à leurs messages', () => {
    render(
      <>
        <TextField label="Titre" name="title" hint="Court" />
        <TextField
          multiline
          label="Motif"
          name="reason"
          error="Obligatoire."
          countMin={20}
          maxLength={2000}
          value="abc"
          onChange={() => undefined}
        />
        <TextField type="checkbox" label="Places libres" name="open" />
      </>,
    );
    expect(screen.getByLabelText('Titre').className).toBe('ds-field__input');
    const reason = screen.getByLabelText('Motif');
    expect(reason.tagName).toBe('TEXTAREA');
    expect(reason.getAttribute('aria-invalid')).toBe('true');
    const described = (reason.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toEqual(['Obligatoire.', '3 caractères sur 2\u202f000 au plus, 20 au moins']);
    expect(screen.getByRole('checkbox', { name: 'Places libres' })).toBeTruthy();
  });

  it('keepRefs : un texte libre qui ressemble à une cote reste sécable', () => {
    const { container } = render(<p>{keepRefs('Voir S-0412, pas iot-2026-capteurs.')}</p>);
    expect(refs(container)).toEqual(['S-0412']);
  });
});
