import { expect, test } from 'playwright/test';
import { ACCOUNTS, openAs, signIn } from './session';

/** Suffixe propre à chaque passage : les parcours se rejouent sur la même base. */
const run = Date.now().toString(36).toUpperCase();
const reference = `E2E-${run}`;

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
