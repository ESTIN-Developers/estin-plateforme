import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Session } from '../lib/session';
import {
  apiFailure,
  fakeApi,
  invalidFields,
  OFFICE,
  signedIn,
  STUDENT,
  TEACHER,
} from '../testing/fake-api';
import { completeFile, FILE_ID, pdfFile, pfeFile, version } from '../testing/pfe';
import { FilePage } from './file-page';
import type { PfeFile } from './types';

const BASE = `/api/v1/pfe-stages/files/${FILE_ID}`;
const UPLOADS = ['Déposer l’autorisation', 'Déposer le mémoire', 'Déposer le rapport de plagiat'];

function open(session: Session, shown: PfeFile, routes: Record<string, unknown> = {}) {
  let current = shown;
  const calls = fakeApi({ ...signedIn(session), [`GET ${BASE}`]: () => current, ...routes });
  render(<FilePage params={{ id: FILE_ID }} />);
  return { calls, become: (next: PfeFile) => (current = next) };
}

const offered = () => UPLOADS.filter((name) => screen.queryByRole('button', { name }));
const choose = (label: RegExp, file: File) =>
  fireEvent.change(screen.getByLabelText(label), { target: { files: [file] } });
const shown = () => screen.findByRole('heading', { name: 'Mémoire final' });

describe('page d’un dossier : qui dépose quoi', () => {
  it.each<[string, Session, PfeFile, string[]]>([
    ['l’étudiant : mémoire et rapport', STUDENT, pfeFile(), UPLOADS.slice(1)],
    ['l’encadrant : l’autorisation', TEACHER, pfeFile(), UPLOADS.slice(0, 1)],
    ['la scolarité : rien', OFFICE, pfeFile(), []],
    ['personne après la programmation', STUDENT, completeFile({ defenseId: 'd1' }), []],
  ])('%s', async (_case, session, file, expected) => {
    open(session, file);
    await shown();
    expect(offered()).toEqual(expected);
  });

  it('nomme les pièces manquantes', async () => {
    open(OFFICE, pfeFile({ missingDocuments: ['plagiarism_report'] }));
    await shown();
    expect(screen.getByText('Incomplet : rapport de plagiat manquant')).toBeTruthy();
  });

  it('dit pourquoi les pièces sont verrouillées et mène à la soutenance', async () => {
    open(STUDENT, completeFile({ defenseId: 'd1' }));
    expect(await screen.findByText(/ne peuvent plus être remplacées/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voir la soutenance' }).getAttribute('href')).toBe(
      '/pfe-stages/soutenances/d1',
    );
    expect(screen.queryByRole('link', { name: 'Programmer la soutenance' })).toBeNull();
  });

  it('propose à la scolarité de programmer un dossier complet', async () => {
    open(OFFICE, completeFile());
    const link = await screen.findByRole('link', { name: 'Programmer la soutenance' });
    expect(link.getAttribute('href')).toBe(`/pfe-stages/soutenances/programmer/${FILE_ID}`);
  });

  it('désactive la programmation d’un dossier incomplet en disant ce qui manque', async () => {
    open(OFFICE, pfeFile({ missingDocuments: ['thesis'] }));
    const button = await screen.findByRole<HTMLButtonElement>('button', {
      name: 'Programmer la soutenance',
    });
    expect(button.disabled).toBe(true);
    const reason = document.getElementById(button.getAttribute('aria-describedby') ?? '');
    expect(reason?.textContent).toBe('Incomplet : mémoire manquant.');
  });

  it('ne propose pas la programmation aux autres rôles', async () => {
    open(TEACHER, completeFile());
    await shown();
    expect(screen.queryByText('Programmer la soutenance')).toBeNull();
  });
});

describe('page d’un dossier : versions et dépôts', () => {
  it('télécharge la dernière version par un lien direct', async () => {
    open(STUDENT, pfeFile({ documents: [version('thesis')] }));
    const link = await screen.findByRole('link', {
      name: 'Télécharger thesis.pdf (version 1)',
    });
    expect(link.getAttribute('href')).toBe(`${BASE}/versions/version-thesis/content`);
    expect(screen.getByText(/Version 1 · 1,4 Mio · déposé le 02\/05\/2027/)).toBeTruthy();
    expect(screen.queryByText(/Historique des versions/)).toBeNull();
  });

  it('ne lit l’historique qu’à son ouverture', async () => {
    const latest = version('thesis', { id: 'v2', version: 2 });
    const { calls } = open(STUDENT, pfeFile({ documents: [latest] }), {
      [`GET ${BASE}/documents/thesis/versions`]: {
        items: [latest, version('thesis', { id: 'v1', fileName: 'brouillon.pdf' })],
      },
    });
    const summary = await screen.findByText('Historique des versions (2)');
    expect(calls.map((call) => call.route)).not.toContain(`GET ${BASE}/documents/thesis/versions`);
    fireEvent.click(summary);
    const old = await screen.findByRole('link', { name: 'Télécharger brouillon.pdf (version 1)' });
    expect(old.getAttribute('href')).toBe(`${BASE}/versions/v1/content`);
  });

  it('envoie le fichier, annonce le dépôt et relit le dossier', async () => {
    const page = open(STUDENT, pfeFile(), {
      [`POST ${BASE}/documents/thesis`]: () => {
        page.become(pfeFile({ documents: [version('thesis')] }));
        return version('thesis');
      },
    });
    await shown();
    choose(/^Mémoire final : fichier/, pdfFile());
    fireEvent.click(screen.getByRole('button', { name: 'Déposer le mémoire' }));
    const notice = await screen.findByText('Pièce déposée : Mémoire final.');
    await waitFor(() => expect(document.activeElement?.contains(notice)).toBe(true));
    expect(await screen.findByRole('link', { name: /Télécharger thesis\.pdf/ })).toBeTruthy();
    const sent = page.calls.find((call) => call.route === `POST ${BASE}/documents/thesis`);
    expect(((sent?.body as FormData).get('file') as File).name).toBe('memoire.pdf');
    expect(screen.getByLabelText(/^Mémoire final : nouvelle version/)).toBeTruthy();
  });

  it.each([
    ['aucun fichier', undefined],
    ['un fichier d’un autre format', pdfFile('memoire.docx', 'application/msword')],
  ])('n’envoie pas %s et le dit sous le champ', async (_case, file) => {
    const { calls } = open(STUDENT, pfeFile());
    await shown();
    if (file) choose(/^Mémoire final : fichier/, file);
    fireEvent.click(screen.getByRole('button', { name: 'Déposer le mémoire' }));
    const field = screen.getByLabelText(/^Mémoire final : fichier/);
    expect(await screen.findByText('Choisissez un fichier PDF.')).toBeTruthy();
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(field);
    expect(calls.filter((call) => call.route.startsWith('POST'))).toEqual([]);
  });

  it('montre l’erreur de champ de l’API sous le fichier', async () => {
    open(STUDENT, pfeFile(), {
      [`POST ${BASE}/documents/thesis`]: invalidFields({ file: 'Ce fichier n’est pas un PDF.' }),
    });
    await shown();
    choose(/^Mémoire final : fichier/, pdfFile());
    fireEvent.click(screen.getByRole('button', { name: 'Déposer le mémoire' }));
    const field = screen.getByLabelText(/^Mémoire final : fichier/);
    await screen.findByText('Ce fichier n’est pas un PDF.');
    await waitFor(() => expect(document.activeElement).toBe(field));
  });

  it('montre le refus de l’API près du bouton', async () => {
    open(STUDENT, pfeFile(), {
      [`POST ${BASE}/documents/thesis`]: apiFailure(
        409,
        'PFE_STAGES_FILE_LOCKED',
        'La soutenance est programmée.',
      ),
    });
    await shown();
    choose(/^Mémoire final : fichier/, pdfFile());
    fireEvent.click(screen.getByRole('button', { name: 'Déposer le mémoire' }));
    const section = screen.getByRole('region', { name: 'Mémoire final' });
    expect(await within(section).findByText('La soutenance est programmée.')).toBeTruthy();
  });

  it('dit qu’un dossier caché n’existe pas, sans proposer de réessayer', async () => {
    open(STUDENT, pfeFile(), {
      [`GET ${BASE}`]: apiFailure(404, 'RESOURCE_NOT_FOUND', 'Ce dossier n’existe pas.'),
    });
    expect(await screen.findByText('Ce dossier n’existe pas.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
  });
});
