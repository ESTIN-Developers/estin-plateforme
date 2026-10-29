import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Alert,
  ApiClientError,
  AppShell,
  Button,
  DataTable,
  PageHeader,
  TextField,
  apiGet,
  defineModule,
  isActive,
  matchModulePage,
} from './index';

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

describe('Button', () => {
  it('est un bouton de type « button » par défaut, variante primaire', () => {
    const out = html(<Button>Enregistrer</Button>);
    expect(out).toContain('type="button"');
    expect(out).toContain('ds-button--primary');
    expect(out).toContain('Enregistrer');
  });

  it('annonce le chargement et se désactive', () => {
    const out = html(<Button loading>Enregistrer</Button>);
    expect(out).toContain('disabled');
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain('Chargement…');
  });
});

describe('TextField', () => {
  it('relie le libellé, l’aide et l’erreur au champ', () => {
    const out = html(
      <TextField
        label="Matricule"
        name="matricule"
        hint="Ex. etu-0001"
        error="Format invalide."
        required
      />,
    );
    const id = /<input[^>]* id="([^"]+)"/.exec(out)?.[1];
    expect(id).toBeTruthy();
    expect(out).toContain(`for="${id}"`);
    expect(out).toContain('(obligatoire)');
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain(`aria-describedby="${id}-aide ${id}-erreur"`);
    expect(out).toContain('role="alert"');
  });
});

describe('DataTable', () => {
  const columns = [
    { key: 'id', header: 'Identifiant' },
    { key: 'nom', header: 'Nom' },
  ];

  it('affiche un titre, des en-têtes et une ligne par élément', () => {
    const out = html(
      <DataTable
        caption="Étudiants"
        columns={columns}
        rows={[{ id: 'etu-0001', nom: 'Test-Etudiant' }]}
        getRowKey={(r) => r.id}
      />,
    );
    expect(out).toContain('<caption>Étudiants</caption>');
    expect(out).toContain('<th scope="col">Identifiant</th>');
    expect(out).toContain('<td>Test-Etudiant</td>');
  });

  it('affiche un message quand il n’y a aucune ligne', () => {
    const out = html(<DataTable caption="Vide" columns={columns} rows={[]} getRowKey={() => ''} />);
    expect(out).toContain('Aucune donnée à afficher.');
    expect(out).toMatch(/colspan="2"/i);
  });
});

describe('AppShell et PageHeader', () => {
  it('signale l’entrée de menu active et propose un lien d’évitement', () => {
    const out = html(
      <AppShell
        appName="Plateforme ESTIN"
        currentPath="/hello/salutations"
        navigation={[
          { href: '/', label: 'Accueil' },
          { href: '/hello', label: 'Hello module' },
        ]}
      >
        <PageHeader title="Titre" description="Description" />
      </AppShell>,
    );
    expect(out).toContain('Aller au contenu');
    expect(out).toContain('<a href="/hello" aria-current="page">Hello module</a>');
    expect(out).toContain('<a href="/">Accueil</a>');
    expect(out).toContain('<h1 class="ds-page-header__title">Titre</h1>');
  });

  it('isActive ne confond pas /hello et /hello-world', () => {
    expect(isActive('/hello', '/hello-world')).toBe(false);
    expect(isActive('/', '/hello')).toBe(false);
  });
});

describe('Alert', () => {
  it('annonce une erreur immédiatement', () => {
    expect(html(<Alert tone="error">Oups</Alert>)).toContain('role="alert"');
    expect(html(<Alert>Info</Alert>)).toContain('role="status"');
  });
});

describe('manifeste de module', () => {
  const Page = () => null;
  const manifest = defineModule({
    id: 'emploi-du-temps',
    label: 'Emploi du temps',
    pages: [
      { path: '', title: 'Accueil', component: Page },
      { path: 'salles/:id', title: 'Salle', component: Page },
    ],
  });

  it('trouve la page et ses paramètres', () => {
    expect(matchModulePage(manifest, [])?.page.title).toBe('Accueil');
    expect(matchModulePage(manifest, ['salles', 'sal-0001'])?.params).toEqual({ id: 'sal-0001' });
    expect(matchModulePage(manifest, ['inconnu'])).toBeUndefined();
  });

  it('refuse un identifiant invalide ou des chemins en double', () => {
    expect(() => defineModule({ id: 'Emploi', label: 'x', pages: [] })).toThrow();
    expect(() =>
      defineModule({
        id: 'x',
        label: 'x',
        pages: [
          { path: 'a', title: 'a', component: Page },
          { path: '/a/', title: 'b', component: Page },
        ],
      }),
    ).toThrow();
  });
});

describe('apiGet', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('renvoie le corps JSON en cas de succès', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ message: 'Bonjour' })),
    );
    await expect(apiGet('/api/v1/hello')).resolves.toEqual({ message: 'Bonjour' });
  });

  it('lève une ApiClientError au format commun', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ code: 'AUTH_TOKEN_MISSING', message: 'Connectez-vous.' }, { status: 401 }),
      ),
    );
    const error = await apiGet('/api/v1/hello/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({
      status: 401,
      code: 'AUTH_TOKEN_MISSING',
      message: 'Connectez-vous.',
    });
  });

  it('refuse un chemin hors /api/', async () => {
    await expect(apiGet('https://exemple.test/x')).rejects.toThrow();
  });
});
