import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiFailure, fakeApi, OFFICE, signedIn } from '../testing/fake-api';
import { defense, slot } from '../testing/pfe';
import { ProposalPage } from './proposal-page';
import type { DefenseProposal } from './types';

const ASK = 'POST /api/v1/pfe-stages/defenses/proposal';
const SCHEDULE = 'POST /api/v1/pfe-stages/defenses';

const line = (id: string, studentId: string) => ({
  assignmentId: id,
  studentId,
  supervisorId: 'ens-0010',
  subjectTitle: `Sujet ${id}`,
  slot: slot({ id: `slot-${id}` }),
  examiners: defense().examiners,
});

const proposal: DefenseProposal = {
  proposals: [line('a', 'etu-0001'), line('b', 'etu-0002'), line('c', 'etu-0003')],
  unplaced: [
    { assignmentId: 'u1', studentId: 'etu-0004', subjectTitle: 'Autre', reason: 'no_slot' },
    {
      assignmentId: 'u2',
      studentId: 'etu-0005',
      subjectTitle: 'Encore',
      reason: 'file_incomplete',
    },
  ],
};

async function ask(answer: DefenseProposal, schedule?: () => unknown) {
  const calls = fakeApi({
    ...signedIn(OFFICE),
    [ASK]: answer,
    [SCHEDULE]: schedule,
  });
  render(<ProposalPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Proposer un planning' }));
  await screen.findByRole('button', { name: 'Proposer à nouveau' });
  return calls;
}

const confirm = () =>
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Programmer' }));

describe('proposition de planning', () => {
  it('programme une à une les lignes retenues ; un échec n’arrête pas les suivantes', async () => {
    const answers: unknown[] = [
      apiFailure(409, 'PFE_STAGES_SLOT_STARTED', 'Cette plage a déjà commencé.'),
      defense({ id: 'd-c' }),
    ];
    const calls = await ask(proposal, () => answers.shift());
    fireEvent.click(screen.getByRole('checkbox', { name: 'Retenir la soutenance de etu-0002' }));
    fireEvent.click(screen.getByRole('button', { name: 'Programmer 2 soutenances' }));
    expect(screen.getByRole('dialog').textContent).toContain('Les convocations sont envoyées');
    confirm();

    expect(await screen.findByText(/1 soutenance programmée\. 1 ligne a échoué/)).toBeTruthy();
    expect(screen.getByText('Cette plage a déjà commencé.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Programmée : voir' }).getAttribute('href')).toBe(
      '/pfe-stages/soutenances/d-c',
    );
    const sent = calls.filter((call) => call.route === SCHEDULE).map((call) => call.body);
    expect(sent).toEqual([
      { assignmentId: 'a', slotId: 'slot-a', examiners: defense().examiners },
      { assignmentId: 'c', slotId: 'slot-c', examiners: defense().examiners },
    ]);
    // Seule la ligne en échec reste à programmer.
    expect(screen.getByRole('button', { name: 'Programmer 1 soutenance' })).toBeTruthy();
  });

  it('dit pourquoi un dossier n’est pas placé et lequel se programme à la main', async () => {
    await ask(proposal);
    expect(screen.getByText(/Aucune plage à venir où l’étudiant/)).toBeTruthy();
    expect(screen.getByText('Le dossier est incomplet.')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: /^Programmer à la main/ })).toHaveLength(1);
  });

  it('dit qu’il n’y a rien à programmer', async () => {
    await ask({ proposals: [], unplaced: [] });
    expect(screen.getByText('Aucun dossier complet n’attend de soutenance.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
