import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Session } from '../lib/session';
import { fakeApi, signedIn, STUDENT, TEACHER } from '../testing/fake-api';
import { internship } from '../testing/internship';
import { AgreementPage } from './agreement-page';
import type { Internship } from './types';

const PATH = `/api/v1/pfe-stages/internships/${internship().id}`;
const TEACHERS = 'GET /api/v1/core-data/teachers?ids=ens-0010&pageSize=100';

function open(session: Session, changes: Partial<Internship> = {}) {
  fakeApi({
    ...signedIn(session),
    [`GET ${PATH}`]: internship({ status: 'approved', ...changes }),
    [`${TEACHERS}&active=true`]: {
      data: [{ id: 'ens-0010', title: 'Pr', firstName: 'Meriem', lastName: 'Lounis' }],
    },
    [`${TEACHERS}&active=false`]: { data: [] },
  });
  render(<AgreementPage params={{ id: internship().id }} />);
}

const agreement = () => screen.findByRole('article');
/** La valeur en face d'un intitulé des informations sur l'étudiant. */
const row = (term: string) =>
  screen.getByText(term, { selector: 'dt' }).nextElementSibling?.textContent;
const BLANK = 'à remplir à la main';

describe('convention de stage', () => {
  it.each(['submitted', 'rejected', 'withdrawn'] as const)(
    'ne s’imprime pas tant que la déclaration est « %s »',
    async (status) => {
      open(STUDENT, { status });
      expect(await screen.findByText(/une fois la déclaration validée/)).toBeTruthy();
      expect(screen.queryByRole('article')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Imprimer' })).toBeNull();
    },
  );

  it('porte les parties, les dix articles et les quatre signatures', async () => {
    open(STUDENT);
    const text = (await agreement()).textContent;
    expect(screen.getByRole('heading', { level: 1, name: 'Convention de stage' })).toBeTruthy();
    expect(screen.getByText('Réf. N° ........ ESTIN/2026-2027')).toBeTruthy();
    expect(screen.getByText("Organisme d'accueil : Soummam Logistique")).toBeTruthy();
    expect(screen.getByText('Pays : Algérie')).toBeTruthy();
    const articles = screen.getAllByRole('listitem').filter((item) => item.closest('article'));
    expect(articles.map((item) => item.textContent.split(' – ')[0])).toEqual(
      Array.from({ length: 10 }, (_, index) => `Article ${index + 1}`),
    );
    expect(text).toContain('Fait à ........, le ........');
    for (const signature of ["Pour l'ESTIN-Béjaïa", 'Co-encadrant', "Pour l'organisme d'accueil"]) {
      expect(screen.getByText(signature)).toBeTruthy();
    }
  });

  it('remplit l’étudiant et laisse vides les lignes que le module ne détient pas', async () => {
    open(STUDENT);
    await screen.findByText('Pr Meriem Lounis');
    expect(row('Nom et prénom')).toBe('Karim Ouali');
    expect(row('Spécialité')).toBe('Cybersécurité');
    expect(row("Encadrant (organisme d'accueil)")).toBe('Karim Haddad (Chef de projet data)');
    expect(row('Durée du stage')).toBe('4 mois');
    expect(row('Date de début')).toBe('1 février 2027');
    for (const term of [
      "Niveau d'études",
      "N° d'inscription",
      'N° de sécurité sociale',
      'Téléphone',
      'E-mail',
    ]) {
      expect(row(term)).toBe(BLANK);
    }
  });

  it('laisse une ligne vide, jamais un identifiant, faute de nom ou de spécialité', async () => {
    open(TEACHER, { studentId: 'etu-9999', supervisorId: 'ens-9999', specialty: null });
    await agreement();
    expect(row('Nom et prénom')).toBe(BLANK);
    expect(row('Encadrant (ESTIN-Béjaïa)')).toBe(BLANK);
    expect(row('Spécialité')).toBe(BLANK);
    expect(screen.queryByText(/etu-9999|ens-9999/)).toBeNull();
  });

  it('omet le téléphone et l’e-mail que l’organisme n’a pas donnés', async () => {
    open(STUDENT, { organizationPhone: '', organizationEmail: '' });
    await agreement();
    expect(screen.queryByText(/^Téléphone \/ fax :/)).toBeNull();
    expect(screen.getAllByText(/^E-mail :/)).toHaveLength(1);
  });

  it('imprime avec le navigateur', async () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    open(STUDENT);
    fireEvent.click(await screen.findByRole('button', { name: 'Imprimer' }));
    expect(print).toHaveBeenCalledOnce();
  });
});
