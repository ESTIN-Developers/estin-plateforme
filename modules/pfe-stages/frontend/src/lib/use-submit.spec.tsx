import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { apiSend, TextField } from '@estin/shell-ui';
import { describe, expect, it, vi } from 'vitest';
import { apiFailure, fakeApi, invalidFields } from '../testing/fake-api';
import { Form } from '../ui/form';
import { useSubmit } from './use-submit';

const onSuccess = vi.fn();

function Sample() {
  const saving = useSubmit();
  return (
    <Form
      submission={saving}
      onSubmit={() => void saving.run(() => apiSend('POST', '/api/v1/a'), onSuccess)}
    >
      <TextField label="Titre" name="title" error={saving.fieldError('title')} />
      <TextField label="Lieu" name="place" error={saving.fieldError('place')} />
      {saving.error && <p>{saving.error.message}</p>}
      <button type="submit">Envoyer</button>
    </Form>
  );
}

const send = () => fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));

describe('useSubmit', () => {
  it('porte chaque erreur de validation sous son champ et place le focus sur le premier', async () => {
    fakeApi({
      'POST /api/v1/a': invalidFields({ place: 'Indiquez le lieu.', title: 'Titre trop court.' }),
    });
    render(<Sample />);
    send();
    await screen.findByText('Titre trop court.');
    expect(screen.getByText('Indiquez le lieu.')).toBeTruthy();
    expect(screen.getByText('Corrigez les champs signalés.')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Titre')));
  });

  it('donne le message de l’API pour une autre erreur, sans marquer de champ', async () => {
    fakeApi({
      'POST /api/v1/a': apiFailure(409, 'PFE_STAGES_SUBJECT_LIMIT_REACHED', 'Limite atteinte.'),
    });
    render(<Sample />);
    send();
    await screen.findByText('Limite atteinte.');
    expect(screen.getByLabelText('Titre').getAttribute('aria-invalid')).toBeNull();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('n’envoie qu’une fois tant que la réponse n’est pas arrivée, puis prévient du succès', async () => {
    const calls = fakeApi({ 'POST /api/v1/a': { id: 1 } });
    render(<Sample />);
    send();
    send();
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith({ id: 1 }));
    expect(calls).toHaveLength(1);
  });
});
