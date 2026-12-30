import { expect, test, type Page } from 'playwright/test';
import { ACCOUNTS, openAs, signIn } from './session';

/** Suffixe propre à chaque passage : les parcours se rejouent sur la même base. */
const run = Date.now().toString(36).toUpperCase();
const reference = `E2E-${run}`;

const row = (page: Page, text: string) => page.getByRole('row').filter({ hasText: text });

test('connexion : une personne sans adhésion voit un refus clair', async ({ browser }) => {
  const { page, context } = await openAs(browser, ACCOUNTS.outsider);
  await expect(
    page.getByText("Vous n'êtes pas membre du laboratoire LITAN", { exact: false }),
  ).toBeVisible();
  await context.close();
});

test('matériel : enregistrer, refuser un doublon, affecter, suivre, étiqueter', async ({
  browser,
}) => {
  const { page, context } = await openAs(browser, ACCOUNTS.lead, '/materiel/equipements');
  await page.getByRole('link', { name: 'Ajouter un matériel' }).click();
  await page.getByLabel(/^Désignation/).fill('Oscilloscope de parcours');
  await page.getByLabel(/^Référence/).fill('LIT-PC-014');
  await page.getByLabel(/^Catégorie/).selectOption({ label: 'Mesure' });
  await page.getByLabel(/^Localisation/).selectOption({ label: 'Atelier' });
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Cette référence existe déjà.')).toBeVisible();
  await expect(page.getByLabel(/^Référence/)).toBeFocused();

  await page.getByLabel(/^Référence/).fill(reference);
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Le matériel est enregistré.')).toBeVisible();
  await expect(page.getByRole('img', { name: `QR code de la fiche ${reference}` })).toBeVisible();

  await page.getByRole('link', { name: 'Modifier', exact: true }).click();
  await page.getByLabel(/^Utilisateur actuel/).selectOption({ label: 'Rayan Yahiaoui' });
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Les modifications sont enregistrées.')).toBeVisible();
  const history = page.getByRole('table', { name: 'Historique des mouvements' });
  await expect(history.getByRole('row')).toHaveCount(2);
  await expect(history).toContainText('Affectation');
  await expect(history).toContainText('Rayan Yahiaoui');
  await expect(page.locator('dl').first()).toContainText('En service');

  await page.goto('/materiel/equipements');
  await page.getByLabel('Désignation ou référence').fill(reference.toLowerCase());
  await expect(page.getByText('1 résultat')).toBeVisible();
  await page.getByLabel('État').selectOption({ label: 'En panne' });
  await expect(page.getByText('Aucun matériel trouvé')).toBeVisible();
  await context.close();
});

test('scan : sans session, la connexion ramène à la fiche', async ({ browser }) => {
  const lead = await openAs(browser, ACCOUNTS.lead, '/materiel/equipements');
  await lead.page.getByLabel('Désignation ou référence').fill('LIT-PC-014');
  await expect(lead.page.getByText('1 résultat')).toBeVisible();
  const href = await lead.page
    .getByRole('link', { name: 'PC portable 15 pouces' })
    .first()
    .getAttribute('href');
  await lead.context.close();

  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(href ?? '');
  await expect(page).toHaveURL(/\/connexion\?retour=/);
  await signIn(page, ACCOUNTS.guest);
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.getByRole('heading', { level: 1 })).toContainText('LIT-PC-014');
  await expect(page.getByRole('table', { name: 'Historique des mouvements' })).toHaveCount(0);
  await context.close();
});

test('composants : emprunter, être refusé, rendre', async ({ browser }) => {
  const { page, context } = await openAs(browser, ACCOUNTS.permanent, '/materiel/emprunts');
  const component = page.getByLabel(/^Composant/);
  await page.getByLabel(/^Rechercher/).fill('Ethernet');
  await expect(component.locator('option')).toHaveCount(2);
  await component.selectOption({ index: 1 });
  await page.getByLabel('Quantité (obligatoire)').fill('9999');
  await expect(page.getByText(/^Stock insuffisant/)).toBeVisible();
  await page.getByLabel('Quantité (obligatoire)').fill('2');
  await page.getByRole('button', { name: "Confirmer l'emprunt" }).click();
  await expect(page.getByText("L'emprunt est enregistré.")).toBeVisible();

  const mine = page.getByRole('table', { name: 'Mes emprunts en cours' });
  const loan = mine.getByRole('row').filter({ hasText: 'Câble Ethernet' }).first();
  await expect(loan).toContainText('2 sur 2');
  const before = await mine.getByRole('row').filter({ hasText: 'Câble Ethernet' }).count();
  await loan.getByRole('button', { name: 'Retourner' }).click();
  await expect(page.getByText('Le retour est enregistré.')).toBeVisible();
  await expect(mine.getByRole('row').filter({ hasText: 'Câble Ethernet' })).toHaveCount(before - 1);
  await context.close();
});

test('demande : déclarer, valider, livrer, ajouter à l’inventaire, être prévenu', async ({
  browser,
}) => {
  const title = `Demande ${run}`;
  const author = await openAs(browser, ACCOUNTS.associate, '/materiel/demandes/nouvelle');
  await author.page.getByLabel(/^Type/).selectOption({ label: 'Nouveau matériel' });
  await author.page.getByLabel(/^Désignation/).fill(title);
  await author.page.getByRole('button', { name: 'Envoyer la demande' }).click();
  await expect(author.page.getByText('Ce champ est obligatoire.')).toBeVisible();
  await author.page.getByLabel(/^Justification/).fill('Parcours de test.');
  await author.page.getByRole('button', { name: 'Envoyer la demande' }).click();
  await expect(author.page.getByText(/La demande est envoyée/)).toBeVisible();

  const lead = await openAs(browser, ACCOUNTS.lead, '/materiel/demandes/a-traiter');
  await row(lead.page, title).getByRole('link').click();
  await lead.page.getByRole('button', { name: 'Refuser' }).click();
  await expect(lead.page.getByText('Indiquez le motif du refus.')).toBeVisible();
  await lead.page.getByRole('button', { name: 'Valider' }).click();
  await lead.page.getByRole('button', { name: 'Passer « En cours »' }).click();
  await lead.page.getByRole('button', { name: 'Marquer comme livrée' }).click();
  await lead.page.getByLabel(/^Référence/).fill(`LIV-${run}`);
  await lead.page.getByLabel(/^Catégorie/).selectOption({ label: 'Mesure' });
  await lead.page.getByLabel(/^Localisation/).selectOption({ label: 'Réserve' });
  await lead.page.getByRole('button', { name: 'Ajouter un matériel' }).click();
  await expect(lead.page.getByRole('link', { name: `LIV-${run}` })).toBeVisible();

  await author.page.goto('/materiel');
  await expect(author.page.getByRole('link', { name: `Demande livrée : ${title}` })).toBeVisible();
  await author.page.goto('/materiel/demandes');
  await row(author.page, title).getByRole('link').click();
  await expect(author.page.getByRole('list', { name: 'Avancement' })).not.toContainText('à venir');
  await author.context.close();
  await lead.context.close();
});

test('maintenance : signaler, prendre en charge, intervenir, résoudre', async ({ browser }) => {
  const reporter = await openAs(browser, ACCOUNTS.associate, '/materiel/equipements');
  await reporter.page.getByLabel('Désignation ou référence').fill('LIT-ROB-003');
  await expect(reporter.page.getByText('1 résultat')).toBeVisible();
  await reporter.page.getByRole('link', { name: 'Kit robot mobile' }).click();
  await reporter.page.getByRole('link', { name: 'Signaler une anomalie' }).click();
  await expect(reporter.page.getByLabel(/^Équipement/)).toContainText('LIT-ROB-003');
  await reporter.page.getByLabel(/^Description/).fill(`Roue bloquée ${run}`);
  await reporter.page.getByRole('button', { name: 'Envoyer le signalement' }).click();
  await expect(reporter.page.getByText(/Le signalement est envoyé/)).toBeVisible();

  const { page, context } = await openAs(browser, ACCOUNTS.lead, '/materiel/maintenance');
  await row(page, 'LIT-ROB-003').first().getByRole('link').click();
  await expect(page.getByText(`Roue bloquée ${run}`)).toBeVisible();
  await page.getByRole('button', { name: 'Prendre en charge' }).click();
  await expect(page.locator('dl').first()).toContainText('En panne');
  await page.getByLabel(/^Type/).selectOption({ label: 'Réparation' });
  await page.getByLabel(/^Intervenant/).selectOption({ label: 'Rayan Yahiaoui' });
  await page.getByLabel(/^Description/).fill('Roulement remplacé.');
  await page.getByRole('button', { name: "Enregistrer l'intervention" }).click();
  await expect(page.getByRole('table', { name: 'Interventions techniques' })).toContainText(
    'Roulement remplacé.',
  );
  await page.getByLabel(/^Compte rendu/).fill('Robot de nouveau utilisable.');
  await page.getByRole('button', { name: 'Marquer comme résolue' }).click();
  await expect(page.locator('dl').first()).toContainText('Disponible');
  await context.close();
  await reporter.context.close();
});

test('administration : double authentification, membres, journal', async ({ browser }) => {
  const { page, context } = await openAs(browser, ACCOUNTS.admin, '/materiel/membres');
  const role = page.getByRole('table').getByLabel(/etu-0055|Nassim Mansouri/);
  await role.selectOption({ label: 'Membre associé' });
  await expect(page.getByRole('status').filter({ hasText: 'est à jour' })).toBeVisible();
  await role.selectOption({ label: 'Invité' });
  await expect(role).toBeEnabled();

  await page.goto('/materiel/journal');
  await expect(row(page, 'Changement de rôle').first()).toContainText('etu-0055');
  await page.getByLabel('Résultat').selectOption({ label: 'Refusée' });
  await expect(row(page, 'etu-0001').first()).toContainText('Accès au module');
  await context.close();

  const lead = await openAs(browser, ACCOUNTS.lead, '/materiel/journal');
  await expect(lead.page.getByText(/ne donne pas accès à cette page/)).toBeVisible();
  await lead.context.close();
});

test('mobile (390 px) : aucun défilement horizontal, menu replié, tableaux en cartes', async ({
  browser,
}) => {
  const { page, context } = await openAs(browser, ACCOUNTS.admin);
  await page.setViewportSize({ width: 390, height: 844 });
  // L'en-tête de la coque (P3) déborde de 103 px sur toutes les pages, /hello comprise :
  // on le laisse passer à la ligne pour ne mesurer que nos écrans. Demandé à P3.
  await page.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = '.ds-app-shell__header, .ds-app-shell__header * { flex-wrap: wrap }';
      document.head.append(style);
    });
  });
  const link = async (path: string) => {
    await page.goto(path);
    return page.getByRole('main').locator('li h2 a, li p a').first().getAttribute('href');
  };
  const pages = [
    '/materiel',
    '/materiel/equipements',
    '/materiel/equipements/nouveau',
    await link('/materiel/equipements'),
    '/materiel/composants',
    '/materiel/composants/nouveau',
    await link('/materiel/composants'),
    '/materiel/emprunts',
    '/materiel/maintenance',
    '/materiel/maintenance/signaler',
    '/materiel/maintenance/preventive',
    await link('/materiel/maintenance'),
    '/materiel/demandes',
    '/materiel/demandes/nouvelle',
    '/materiel/demandes/a-traiter',
    await link('/materiel/demandes/a-traiter'),
    '/materiel/membres',
    '/materiel/journal',
  ];
  for (const path of pages) {
    await page.goto(path ?? '');
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Chargement…')).toHaveCount(0);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `défilement horizontal sur ${path}`).toBeLessThanOrEqual(0);
    await expect(page.getByRole('table')).toHaveCount(0);
  }
  await page.goto('/materiel/equipements');
  const menu = page.getByRole('navigation', { name: 'Matériel du laboratoire' });
  await expect(menu.getByRole('link', { name: 'Journal' })).toBeHidden();
  await menu.getByRole('button').click();
  await menu.getByRole('link', { name: 'Journal' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Journal des actions');
  await context.close();
});
