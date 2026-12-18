import { fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Alert,
  Button,
  DataTable,
  FilterGroup,
  PageHeader,
  Ref,
  TextField,
  keepRefs,
  type DataTableColumn,
} from './index';

describe('Alert', () => {
  it.each([
    ['info', 'status', 'banner'],
    ['success', 'status', 'banner ok'],
    ['warning', 'alert', 'banner warn'],
    ['error', 'alert', 'inline-error'],
  ] as const)('ton « %s » : rôle %s, classes « %s »', (tone, role, className) => {
    render(
      <Alert tone={tone} title="Titre du message">
        <p>Contenu du message.</p>
      </Alert>,
    );
    const alert = screen.getByRole(role);
    expect(alert.getAttribute('data-tone')).toBe(tone);
    expect(alert.className).toBe(className);
    expect(within(alert).getByText('Titre du message')).toBeTruthy();
    expect(within(alert).getByText('Contenu du message.')).toBeTruthy();
  });

  it('est une information polie par défaut', () => {
    render(<Alert>Rien à signaler.</Alert>);
    const alert = screen.getByRole('status');
    expect(alert.getAttribute('data-tone')).toBe('info');
    expect(alert.textContent).toBe('Rien à signaler.');
  });

  it('met le titre dans l’en-tête du bandeau, ou en gras pour une erreur', () => {
    const { container } = render(
      <>
        <Alert tone="success" title="Enregistré">
          Le sujet est enregistré.
        </Alert>
        <Alert tone="error" title="Échec">
          Le sujet n’est pas enregistré.
        </Alert>
      </>,
    );
    expect(container.querySelector('.banner-h')?.textContent).toBe('Enregistré');
    expect(container.querySelector('.banner-b')?.textContent).toBe('Le sujet est enregistré.');
    expect(container.querySelector('.inline-error > b')?.textContent).toBe('Échec');
  });

  it('focalisable par programme quand on lui donne une référence (N-2)', () => {
    const ref = { current: null as HTMLDivElement | null };
    render(
      <Alert tone="success" ref={ref}>
        Enregistré.
      </Alert>,
    );
    expect(ref.current?.getAttribute('role')).toBe('status');
    expect(ref.current?.getAttribute('tabindex')).toBe('-1');
    render(<Alert tone="info">Sans référence.</Alert>);
    expect(screen.getByText('Sans référence.').closest('[role]')?.hasAttribute('tabindex')).toBe(
      false,
    );
  });

  it('n’affiche pas d’en-tête sans titre', () => {
    const { container } = render(<Alert tone="warning">Attention.</Alert>);
    expect(container.querySelector('.banner-h')).toBeNull();
    const { container: error } = render(<Alert tone="error">Oups.</Alert>);
    expect(error.querySelector('b')).toBeNull();
  });
});

describe('Button', () => {
  it('est un bouton de type « button », variante primaire, par défaut', () => {
    render(<Button>Enregistrer</Button>);
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Enregistrer' });
    expect(button.type).toBe('button');
    expect(button.className).toBe('btn btn-primary');
    expect(button.disabled).toBe(false);
    expect(button.hasAttribute('aria-busy')).toBe(false);
  });

  it.each([
    ['secondary', 'md', 'btn btn-secondary'],
    ['danger', 'md', 'btn btn-danger'],
    ['primary', 'sm', 'btn btn-primary btn-sm'],
    ['ghost', 'md', 'link-btn'],
    ['ghost', 'sm', 'link-btn sm'],
  ] as const)('variante %s, taille %s : classes « %s »', (variant, size, className) => {
    render(
      <Button variant={variant} size={size}>
        Action
      </Button>,
    );
    expect(screen.getByRole('button', { name: 'Action' }).className).toBe(className);
  });

  it('garde le type, la classe et les attributs donnés', () => {
    const onClick = vi.fn();
    render(
      <Button type="submit" className="no-print" aria-describedby="aide" onClick={onClick}>
        Envoyer
      </Button>,
    );
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Envoyer' });
    expect(button.type).toBe('submit');
    expect(button.className).toBe('btn btn-primary no-print');
    expect(button.getAttribute('aria-describedby')).toBe('aide');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('désactivé, il ne réagit pas au clic', () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Supprimer
      </Button>,
    );
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Supprimer' });
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('en chargement : désactivé, occupé, nommé « Chargement… »', () => {
    render(<Button loading>Enregistrer</Button>);
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Chargement…' });
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.querySelector('.spin')?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByText('Enregistrer')).toBeNull();
  });

  it('rend le focus au bouton à la fin du chargement, s’il est resté sur la page (N-2)', () => {
    const { rerender } = render(<Button loading>Exporter</Button>);
    expect(document.activeElement).toBe(document.body);
    rerender(<Button>Exporter</Button>);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Exporter' }));
  });

  it('ne prend pas le focus qu’un autre élément a reçu pendant le chargement', () => {
    const { rerender } = render(
      <>
        <input aria-label="Ailleurs" />
        <Button loading>Exporter</Button>
      </>,
    );
    const other = screen.getByRole('textbox', { name: 'Ailleurs' });
    other.focus();
    rerender(
      <>
        <input aria-label="Ailleurs" />
        <Button>Exporter</Button>
      </>,
    );
    expect(document.activeElement).toBe(other);
  });

  it('en chargement, la variante discrète n’a pas de roue', () => {
    render(
      <Button variant="ghost" loading>
        Retirer
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Chargement…' });
    expect(button.querySelector('.spin')).toBeNull();
  });

  it('reçoit une référence : le bouton lui-même (focus rendu à la fermeture d’un panneau, N3-2)', () => {
    const ref = createRef<HTMLButtonElement>();
    render(<Button ref={ref}>Annuler la soutenance</Button>);
    expect(ref.current).toBe(screen.getByRole('button', { name: 'Annuler la soutenance' }));
  });
});

describe('TextField', () => {
  it('relie le libellé, l’aide et l’erreur au champ', () => {
    render(
      <TextField
        label="Matricule"
        name="matricule"
        hint="Ex. etu-0001"
        error="Format invalide."
        required
      />,
    );
    const input = screen.getByLabelText<HTMLInputElement>('Matricule (obligatoire)');
    expect(screen.getByRole('textbox', { name: /^Matricule/ })).toBe(input);
    expect(input.name).toBe('matricule');
    expect(input.type).toBe('text');
    expect(input.required).toBe(true);
    expect(input.className).toBe('input');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(`${input.id}-aide ${input.id}-erreur`);
    expect(document.getElementById(`${input.id}-aide`)?.textContent).toBe('Ex. etu-0001');
    const error = screen.getByRole('alert');
    expect(error.id).toBe(`${input.id}-erreur`);
    expect(error.textContent).toBe('Format invalide.');
    expect(input.closest('.field')?.className).toBe('field has-error');
  });

  it('sans aide ni erreur, le champ n’est décrit par rien et reste valide', () => {
    render(<TextField label="Titre" name="title" defaultValue="Sujet" />);
    const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Titre' });
    expect(input.value).toBe('Sujet');
    expect(input.hasAttribute('aria-describedby')).toBe(false);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(input.closest('.field')?.className).toBe('field');
  });

  it('transmet la saisie et les attributs du contrôle', () => {
    const onChange = vi.fn();
    render(<TextField label="Places" name="capacity" type="number" min={1} onChange={onChange} />);
    const input = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Places' });
    expect(input.min).toBe('1');
    expect(input.className).toBe('input w-sm');
    fireEvent.change(input, { target: { value: '3' } });
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('affiche une case à cocher devant son libellé', () => {
    render(
      <TextField label="Sujet ouvert" name="open" type="checkbox" hint="Visible des étudiants" />,
    );
    const checkbox = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Sujet ouvert' });
    expect(checkbox.className).toBe('');
    expect(checkbox.getAttribute('aria-describedby')).toBe(`${checkbox.id}-aide`);
    expect(checkbox.parentElement?.className).toBe('check');
    expect(checkbox.nextElementSibling?.tagName).toBe('LABEL');
    expect(checkbox.closest('.field')?.className).toBe('field field-choice');
  });

  it('donne au dépôt de fichier son style de bouton', () => {
    render(<TextField label="Rapport" name="file" type="file" accept=".pdf" />);
    const input = screen.getByLabelText<HTMLInputElement>('Rapport');
    expect(input.type).toBe('file');
    expect(input.className).toBe('file-input');
  });

  it('multiligne : une zone de texte, avec le même libellé, la même aide et la même erreur', () => {
    const onChange = vi.fn();
    render(
      <TextField
        multiline
        rows={6}
        label="Description"
        name="description"
        hint="Le contexte."
        error="Saisissez la description."
        maxLength={4000}
        value=""
        onChange={onChange}
      />,
    );
    const area = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Description' });
    expect(area.tagName).toBe('TEXTAREA');
    expect(area.name).toBe('description');
    expect(area.rows).toBe(6);
    expect(area.maxLength).toBe(4000);
    expect(area.className).toBe('input textarea');
    expect(area.getAttribute('aria-invalid')).toBe('true');
    expect(area.getAttribute('aria-describedby')).toBe(`${area.id}-aide ${area.id}-erreur`);
    fireEvent.change(area, { target: { value: 'Deux lignes\net plus' } });
    expect(onChange).toHaveBeenCalledOnce();
    expect(area.closest('.field')?.className).toBe('field has-error');
  });

  it('compte les caractères saisis, avec le minimum et le maximum attendus', () => {
    const { rerender } = render(
      <TextField
        multiline
        label="Problématique"
        name="problemStatement"
        maxLength={2000}
        countMin={200}
        value="Un problème."
        onChange={() => undefined}
      />,
    );
    const area = screen.getByRole('textbox', { name: 'Problématique' });
    const count = document.getElementById(`${area.id}-compte`);
    expect(count?.textContent).toBe('12 caractères sur 2\u202f000 au plus, 200 au moins');
    expect(area.getAttribute('aria-describedby')).toBe(`${area.id}-compte`);
    rerender(
      <TextField
        multiline
        label="Problématique"
        name="problemStatement"
        maxLength={2000}
        countMin={200}
        value={'a'.repeat(250)}
        onChange={() => undefined}
      />,
    );
    expect(count?.textContent).toBe('250 caractères sur 2\u202f000 au plus');
  });
});

describe('FilterGroup', () => {
  const options = [
    { value: '', label: 'Toutes' },
    { value: 'pending', label: 'En attente' },
    { value: 'accepted', label: 'Acceptées' },
  ];

  it('groupe nommé de boutons à bascule : le choix courant est enfoncé', () => {
    const onChange = vi.fn();
    render(
      <FilterGroup
        label="Statut des candidatures"
        options={options}
        value="pending"
        onChange={onChange}
      />,
    );
    const group = screen.getByRole('group', { name: 'Statut des candidatures' });
    expect(group.className).toBe('filters');
    const buttons = within(group).getAllByRole<HTMLButtonElement>('button');
    expect(
      buttons.map((button) => [button.textContent, button.getAttribute('aria-pressed')]),
    ).toEqual([
      ['Toutes', 'false'],
      ['En attente', 'true'],
      ['Acceptées', 'false'],
    ]);
    expect(buttons.every((button) => button.type === 'button')).toBe(true);
    fireEvent.click(within(group).getByRole('button', { name: 'Acceptées' }));
    expect(onChange).toHaveBeenCalledWith('accepted');
  });

  it('rendu en onglets sur demande', () => {
    render(
      <FilterGroup look="tabs" label="Onglets" options={options} value="" onChange={vi.fn()} />,
    );
    expect(screen.getByRole('group', { name: 'Onglets' }).className).toBe('filters tabs');
  });
});

describe('DataTable', () => {
  interface Row {
    id: string;
    name: string;
    count: number;
  }
  const columns: DataTableColumn<Row>[] = [
    { key: 'id', header: 'Identifiant' },
    { key: 'name', header: 'Nom', render: (row) => <strong>{row.name}</strong> },
    { key: 'count', header: 'Nombre', align: 'right' },
  ];

  it('affiche son titre, ses en-têtes de colonne et une ligne par élément', () => {
    render(
      <DataTable
        caption="Étudiants"
        columns={columns}
        rows={[
          { id: 'etu-0001', name: 'Test-Etudiant', count: 2 },
          { id: 'etu-0002', name: 'Autre-Etudiant', count: 0 },
        ]}
        getRowKey={(row) => row.id}
      />,
    );
    const table = screen.getByRole('table', { name: 'Étudiants' });
    expect(table.className).toBe('table');
    expect(table.parentElement?.className).toBe('table-scroll');
    const headers = within(table).getAllByRole('columnheader');
    expect(headers.map((header) => header.textContent)).toEqual(['Identifiant', 'Nom', 'Nombre']);
    expect(headers.every((header) => header.getAttribute('scope') === 'col')).toBe(true);
    const [, first, second] = within(table).getAllByRole('row');
    expect(second).toBeTruthy();
    const [id, name, count] = within(first as HTMLElement).getAllByRole('cell');
    expect([id, name, count].map((cell) => cell?.textContent)).toEqual([
      'etu-0001',
      'Test-Etudiant',
      '2',
    ]);
    expect(name?.querySelector('strong')).toBeTruthy();
    expect(id?.hasAttribute('data-align')).toBe(false);
    expect(count?.getAttribute('data-align')).toBe('right');
    expect(headers[2]?.getAttribute('data-align')).toBe('right');
  });

  it('masque visuellement le titre et encadre le tableau sur demande', () => {
    const { container } = render(
      <DataTable
        caption="Pièces"
        hideCaption
        columns={columns}
        rows={[]}
        getRowKey={(row) => row.id}
      />,
    );
    expect(screen.getByRole('table', { name: 'Pièces' })).toBeTruthy();
    expect(container.querySelector('caption')?.className).toBe('vh');
    expect(container.firstElementChild?.className).toBe('table-wrap');
  });

  it('donne à chaque cellule l’en-tête de sa colonne (fiches du téléphone) et garde une valeur courte sur une ligne', () => {
    render(
      <DataTable
        caption="Étudiants"
        columns={[{ ...columns[0], nowrap: true } as DataTableColumn<Row>, ...columns.slice(1)]}
        rows={[{ id: 'etu-0001', name: 'Test-Etudiant', count: 2 }]}
        getRowKey={(row) => row.id}
      />,
    );
    const [id, name, count] = screen.getAllByRole('cell');
    expect([id, name, count].map((cell) => cell?.getAttribute('data-label'))).toEqual([
      'Identifiant',
      'Nom',
      'Nombre',
    ]);
    expect(id?.className).toBe('nowrap');
    expect(name?.hasAttribute('class')).toBe(false);
    // La valeur est dans son propre bloc : sur un téléphone, l'en-tête s'affiche à sa gauche.
    expect(name?.querySelector(':scope > .cell > strong')?.textContent).toBe('Test-Etudiant');
  });

  it('marque les cellules sans valeur : ni valeur ni libellé sur une fiche du téléphone (N3-4)', () => {
    interface Line {
      id: string;
      note?: string;
      count: number;
      action: boolean;
    }
    render(
      <DataTable<Line>
        caption="Candidatures"
        columns={[
          { key: 'id', header: 'Identifiant', nowrap: true },
          { key: 'note', header: 'Remarque' },
          { key: 'count', header: 'Nombre', render: (row) => row.count },
          {
            key: 'action',
            header: 'Action',
            nowrap: true,
            render: (row) => row.action && <button type="button">Retirer</button>,
          },
          { key: 'empty', header: 'Vide', render: () => null },
          { key: 'blank', header: 'Blanc', render: () => '' },
        ]}
        rows={[{ id: 'etu-0001', count: 0, action: false }]}
        getRowKey={(row) => row.id}
      />,
    );
    const cells = screen.getAllByRole('cell');
    const blank = (label: string) =>
      cells
        .find((cell) => cell.getAttribute('data-label') === label)
        ?.classList.contains('is-blank');
    // `0` est une valeur ; `false`, `null`, une chaîne vide ou une propriété absente n'en sont pas.
    expect(blank('Identifiant')).toBe(false);
    expect(blank('Nombre')).toBe(false);
    expect(blank('Remarque')).toBe(true);
    expect(blank('Action')).toBe(true);
    expect(blank('Vide')).toBe(true);
    expect(blank('Blanc')).toBe(true);
    // La cellule reste dans le tableau (colonnes alignées sur un grand écran).
    expect(cells).toHaveLength(6);
    expect(cells[3]?.className).toBe('nowrap is-blank');
  });

  it('sur un téléphone (fiches), une cellule sans valeur ne s’affiche pas (N3-4)', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'sceau.css'), 'utf8');
    const phone = css.slice(css.indexOf('@media (max-width: 600px)'));
    expect(phone).toMatch(/\.table td\.is-blank \{\s*display: none;\s*\}/);
  });

  it('nomme chaque ligne par sa première colonne : tableau « rubrique / détail »', () => {
    render(
      <DataTable
        caption="Fiche"
        rowHeaders
        columns={[
          { key: 'label', header: 'Rubrique' },
          { key: 'value', header: 'Détail' },
        ]}
        rows={[{ label: 'Encadrant', value: 'Samia Belkacem' }]}
        getRowKey={(row) => row.label}
      />,
    );
    const table = screen.getByRole('table', { name: 'Fiche' });
    expect(table.className).toBe('table pairs');
    const header = within(table).getByRole('rowheader', { name: 'Encadrant' });
    expect(header.getAttribute('scope')).toBe('row');
    // Deux colonnes : la rubrique sert de libellé, le détail n'en répète pas l'en-tête.
    const detail = within(table).getByRole('cell', { name: 'Samia Belkacem' });
    expect(detail.hasAttribute('data-label')).toBe(false);
  });

  describe('cadre qui défile', () => {
    const size = (name: 'scrollWidth' | 'clientWidth', value: number) =>
      Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value });

    beforeEach(() => {
      // jsdom ne calcule ni tailles ni ResizeObserver : le cadre mesure 300 px, son tableau 600.
      size('scrollWidth', 600);
      size('clientWidth', 300);
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private readonly callback: () => void) {}
          observe() {
            this.callback();
          }
          disconnect = vi.fn();
        },
      );
    });
    afterEach(() => {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollWidth');
      Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth');
      vi.unstubAllGlobals();
    });

    it('tableau trop large : région nommée, atteignable au clavier pour défiler', () => {
      render(
        <DataTable
          caption="Pièces du dossier"
          hideCaption
          columns={columns}
          rows={[]}
          getRowKey={(row) => row.id}
        />,
      );
      const region = screen.getByRole('region', { name: 'Pièces du dossier' });
      expect(region.className).toBe('table-wrap');
      expect(region.getAttribute('tabindex')).toBe('0');
      expect(within(region).getByRole('table', { name: 'Pièces du dossier' })).toBeTruthy();
    });

    it('tableau qui tient : ni région ni arrêt de tabulation', () => {
      size('scrollWidth', 300);
      const { container } = render(
        <DataTable caption="Pièces" columns={columns} rows={[]} getRowKey={(row) => row.id} />,
      );
      expect(screen.queryByRole('region')).toBeNull();
      expect(container.firstElementChild?.hasAttribute('tabindex')).toBe(false);
    });
  });

  it('affiche un message sur toute la largeur quand il n’y a aucune ligne', () => {
    const { rerender } = render(
      <DataTable caption="Vide" columns={columns} rows={[]} getRowKey={(row) => row.id} />,
    );
    const cell = screen.getByRole('cell', { name: 'Aucune donnée à afficher.' });
    expect(cell.getAttribute('colspan')).toBe('3');
    expect(cell.className).toBe('table-empty');
    // Sans ligne, les en-têtes peuvent passer à la ligne : le message ne défile jamais.
    expect(screen.getByRole('table', { name: 'Vide' }).className).toBe('table is-empty');
    rerender(
      <DataTable
        caption="Vide"
        columns={columns}
        rows={[]}
        getRowKey={(row) => row.id}
        emptyMessage="Aucun étudiant."
      />,
    );
    expect(screen.getByRole('cell', { name: 'Aucun étudiant.' })).toBeTruthy();
  });
});

describe('PageHeader', () => {
  it('affiche le titre de la page, son chapeau et ses actions', () => {
    const { container } = render(
      <PageHeader
        title="Mes sujets"
        description="Les sujets que vous proposez."
        actions={<Button>Proposer un sujet</Button>}
      />,
    );
    const title = screen.getByRole('heading', { level: 1, name: 'Mes sujets' });
    expect(title.className).toBe('page-title');
    expect(container.querySelector('.page-head .lead')?.textContent).toBe(
      'Les sujets que vous proposez.',
    );
    const actions = container.querySelector('.page-head > .row');
    expect(
      within(actions as HTMLElement).getByRole('button', { name: 'Proposer un sujet' }),
    ).toBeTruthy();
  });

  it('se réduit au titre', () => {
    const { container } = render(<PageHeader title="Avis" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Avis' })).toBeTruthy();
    expect(container.querySelector('.lead')).toBeNull();
    expect(container.querySelector('.row')).toBeNull();
  });
});

describe('cotes et identifiants d’un seul tenant (UI-5)', () => {
  const unbroken = (container: HTMLElement) =>
    [...container.querySelectorAll('.nobr')].map((element) => element.textContent);

  it('Ref : une cote qui ne se coupe pas à ses tirets', () => {
    const { container } = render(<Ref>PFE-2027-014</Ref>);
    expect(container.innerHTML).toBe('<span class="nobr">PFE-2027-014</span>');
  });

  it('keepRefs : chaque cote ou identifiant d’un texte, le reste tel quel', () => {
    const { container } = render(
      <>
        <p>{keepRefs('Vous êtes affecté au sujet PFE-2027-001')}</p>
        <p>{keepRefs('PFE-2027-002 · etu-0084')}</p>
        <p>{keepRefs('Soutenance S-0001 par adm-0001, promotion pro-2026-3cs-ia.')}</p>
      </>,
    );
    expect(unbroken(container)).toEqual([
      'PFE-2027-001',
      'PFE-2027-002',
      'etu-0084',
      'S-0001',
      'adm-0001',
      'pro-2026-3cs-ia',
    ]);
    expect([...container.querySelectorAll('p')].map((p) => p.textContent)).toEqual([
      'Vous êtes affecté au sujet PFE-2027-001',
      'PFE-2027-002 · etu-0084',
      'Soutenance S-0001 par adm-0001, promotion pro-2026-3cs-ia.',
    ]);
  });

  it('keepRefs : un texte sans cote reste une chaîne ; un nom de fichier n’est pas une cote', () => {
    expect(keepRefs('Sujets de PFE (2026-2027)')).toBe('Sujets de PFE (2026-2027)');
    expect(keepRefs('PFE-2027-014_memoire_v2.pdf')).toBe('PFE-2027-014_memoire_v2.pdf');
  });

  it('keepRefs : chaque forme réelle d’identifiant (référentiel et module), et elle seule', () => {
    const { container } = render(
      <p>
        {keepRefs(
          'PFE-2027-001 PFE-2027-1234 S-0001 S-12345 etu-0084 ens-0010 adm-0001 tst-0001 ' +
            'dep-0002 au-2026-2027 pro-2026-1cp pro-2026-3cs-ia grp-2026-3cs-ia-g1 ' +
            'grp-2026-2cp-g2 sal-c101 sal-amphi-a',
        )}
      </p>,
    );
    expect(unbroken(container)).toEqual([
      'PFE-2027-001',
      'PFE-2027-1234',
      'S-0001',
      'S-12345',
      'etu-0084',
      'ens-0010',
      'adm-0001',
      'tst-0001',
      'dep-0002',
      'au-2026-2027',
      'pro-2026-1cp',
      'pro-2026-3cs-ia',
      'grp-2026-3cs-ia-g1',
      'grp-2026-2cp-g2',
      'sal-c101',
      'sal-amphi-a',
    ]);
  });

  it('keepRefs : un texte libre qui ressemble à un identifiant reste sécable (M-2)', () => {
    for (const text of [
      'Plateforme iot-2026-capteurs-intelligents-pour-agriculture-de-precision',
      'ia-2027-deep-learning-applique',
      'Projet de-2027-a',
      'pro-2026-3cs-ia-plateforme-de-suivi-des-cultures-sous-serre',
      'etu-00841',
      'sal-salle-de-reunion-du-departement-informatique',
      'XYZ-2027',
      'AB-12345',
    ]) {
      expect(keepRefs(text)).toBe(text);
    }
  });

  it('dans un tableau : les cotes d’une cellule de texte, même sans option nowrap', () => {
    const { container } = render(
      <DataTable
        caption="Journal"
        rowHeaders
        columns={[
          { key: 'action', header: 'Opération' },
          { key: 'person', header: 'Auteur' },
          { key: 'target', header: 'Objet' },
        ]}
        rows={[
          {
            action: 'Affectation de PFE-2027-002',
            person: 'adm-0001',
            target: 'PFE-2027-002 · etu-0084',
          },
        ]}
        getRowKey={(row) => row.person}
      />,
    );
    expect(unbroken(container)).toEqual(['PFE-2027-002', 'adm-0001', 'PFE-2027-002', 'etu-0084']);
    expect(screen.getByRole('cell', { name: 'PFE-2027-002 · etu-0084' })).toBeTruthy();
  });

  it('dans l’aide et l’erreur d’un champ', () => {
    const { container } = render(
      <TextField
        label="Encadrant"
        name="teacherId"
        hint="Identifiant de l'encadrant, par exemple ens-0007."
        error="Le sujet PFE-2027-099 n'existe pas."
      />,
    );
    expect(unbroken(container)).toEqual(['ens-0007', 'PFE-2027-099']);
    expect(screen.getByRole('textbox', { name: 'Encadrant' }).getAttribute('aria-invalid')).toBe(
      'true',
    );
  });

  it('dans un message et un en-tête de page : titre, texte et chapeau', () => {
    const { container } = render(
      <>
        <PageHeader title="Sujet PFE-2027-001" description="Cote PFE-2027-001" />
        <Alert tone="success" title="Vous êtes affecté au sujet PFE-2027-001">
          Le sujet {'PFE-2027-001'} est complet.
        </Alert>
      </>,
    );
    expect(unbroken(container)).toEqual([
      'PFE-2027-001',
      'PFE-2027-001',
      'PFE-2027-001',
      'PFE-2027-001',
    ]);
    expect(container.querySelector('.banner-h')?.textContent).toBe(
      'Vous êtes affecté au sujet PFE-2027-001',
    );
    expect(container.querySelector('.banner-b')?.textContent).toBe(
      'Le sujet PFE-2027-001 est complet.',
    );
  });
});
