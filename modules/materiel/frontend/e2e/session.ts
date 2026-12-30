import { createHmac } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Browser, type BrowserContext, type Page } from 'playwright/test';

/** Comptes de test de P1 (mot de passe public, documenté dans comptes-de-test.md). */
export const ACCOUNTS = {
  admin: 'adm-0001',
  lead: 'ens-0010',
  permanent: 'ens-0002',
  associate: 'etu-0083',
  guest: 'etu-0055',
  outsider: 'etu-0001',
} as const;
const PASSWORD = 'estin-dev';

const authDir = join(import.meta.dirname, '.auth');
const secretFile = (person: string) => join(authDir, `${person}.totp`);

/** Code TOTP (RFC 6238 : SHA-1, 30 s, 6 chiffres), comme une application d'authentification. */
export function totp(secret: string, now = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret.replace(/\s/g, '').toUpperCase()]
    .map((letter) => alphabet.indexOf(letter).toString(2).padStart(5, '0'))
    .join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 30_000)));
  const hash = createHmac('sha1', key).update(counter).digest();
  const offset = (hash[19] ?? 0) & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/**
 * Connexion par les vraies pages : adresse dans la coque, mot de passe chez Keycloak, puis code à usage
 * unique pour un rôle sensible (A1-08). Le secret créé au premier passage est gardé dans `.auth/` ; si le
 * compte a déjà une application d'authentification, la retirer dans la console Keycloak.
 */
export async function signIn(page: Page, person: string): Promise<void> {
  if (new URL(page.url(), 'http://x').pathname !== '/connexion') await page.goto('/connexion');
  await page.locator('input[name="email"]').fill(`${person}@estin.dz`);
  await page.locator('form:has(input[name="email"]) [type="submit"]').click();
  await page.locator('#password').fill(PASSWORD);
  await page.locator('#kc-login').click();

  const back = page.waitForURL((url) => !url.pathname.startsWith('/realms/'), { timeout: 15_000 });
  const enrol = page.locator('#mode-manual');
  const otp = page.locator('#otp');
  await Promise.race([back, enrol.waitFor(), otp.waitFor()]).catch(() => undefined);
  if (await enrol.isVisible().catch(() => false)) {
    await enrol.click();
    const secret = (await page.locator('#kc-totp-secret-key').innerText()).replace(/\s/g, '');
    mkdirSync(authDir, { recursive: true });
    writeFileSync(secretFile(person), secret, { mode: 0o600 });
    await page.locator('#totp').fill(totp(secret));
    await page.locator('#userLabel').fill('Parcours de test');
    await page.locator('#saveTOTPBtn').click();
  } else if (await otp.isVisible().catch(() => false)) {
    if (!existsSync(secretFile(person))) {
      throw new Error(
        `${person} a déjà un code à usage unique : le retirer dans la console Keycloak.`,
      );
    }
    await otp.fill(totp(readFileSync(secretFile(person), 'utf8')));
    await page.locator('#kc-login').click();
  }
  await page.waitForURL((url) => !url.pathname.startsWith('/realms/'));
}

/** Contexte connecté, sur une page du module. */
export async function openAs(
  browser: Browser,
  person: string,
  path = '/materiel',
): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, person);
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  return { page, context };
}
