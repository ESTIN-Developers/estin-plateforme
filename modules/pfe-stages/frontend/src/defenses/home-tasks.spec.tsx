import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Session } from '../lib/session';
import { apiFailure, fakeApi, OFFICE, STUDENT, TEACHER } from '../testing/fake-api';
import { completeFile, defense, pfeFile } from '../testing/pfe';
import { DefenseTasks } from './home-tasks';
import type { Defense } from './types';
import type { PfeFile } from '../files/types';

function open(session: Session, files: PfeFile[], defenses: Defense[]) {
  const calls = fakeApi({
    'GET /api/v1/pfe-stages/files': { items: files },
    'GET /api/v1/pfe-stages/defenses': { items: defenses },
  });
  render(<DefenseTasks session={session} />);
  return calls;
}

const tasks = async () => (await screen.findAllByRole('listitem')).map((item) => item.textContent);

describe('tâches d’accueil des dossiers et soutenances', () => {
  it('étudiant : ses pièces à déposer, pas l’autorisation de l’encadrant', async () => {
    open(STUDENT, [pfeFile()], []);
    expect(await tasks()).toEqual([
      'À déposer : mémoire final et rapport de plagiat. Ouvrir mon dossier',
    ]);
  });

  it('étudiant : la date de sa soutenance', async () => {
    open(STUDENT, [completeFile({ defenseId: 'd' })], [defense()]);
    expect(await tasks()).toEqual(['Votre soutenance : 20/06/2099 à 09:00. Voir ma soutenance']);
  });

  it('enseignant : autorisations et rapports qui lui reviennent', async () => {
    const chaired = defense({
      status: 'held',
      examiners: [{ teacherId: 'ens-0010', role: 'president' }],
    });
    open(TEACHER, [pfeFile(), completeFile({ id: 'b' })], [chaired]);
    expect(await tasks()).toEqual([
      '1 autorisation de soutenance à déposer. Voir les dossiers de mes étudiants',
      '1 rapport de soutenance à déposer. Voir mes jurys',
    ]);
  });

  it('scolarité : dossiers à programmer et à archiver', async () => {
    open(
      OFFICE,
      [completeFile(), completeFile({ id: 'b' })],
      [defense({ status: 'report_submitted' })],
    );
    expect(await tasks()).toEqual([
      '2 dossiers complets à programmer. Voir les dossiers',
      '1 dossier à archiver. Voir les soutenances',
    ]);
  });

  it('n’affiche rien quand il n’y a rien à faire', async () => {
    const calls = open(OFFICE, [pfeFile()], []);
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('dit l’échec de lecture', async () => {
    fakeApi({
      'GET /api/v1/pfe-stages/files': apiFailure(503, 'SERVICE_UNAVAILABLE', 'Indisponible.'),
      'GET /api/v1/pfe-stages/defenses': { items: [] },
    });
    render(<DefenseTasks session={OFFICE} />);
    expect(await screen.findByText('Indisponible.')).toBeTruthy();
  });
});
