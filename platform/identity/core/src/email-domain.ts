/**
 * Domaine unique des comptes de la plateforme (A1-01, A1-02).
 * Seules les adresses `…@estin.dz` peuvent se connecter ou recevoir un compte.
 */
export const ALLOWED_EMAIL_DOMAIN = 'estin.dz';

/** Même règle, sous forme d'expression régulière (reprise dans le profil utilisateur Keycloak). */
export const ESTIN_EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@estin\.dz$/;

/** Longueur maximale d'une adresse (RFC 5321). */
const MAX_EMAIL_LENGTH = 254;

export type EmailCheck =
  { ok: true; email: string } | { ok: false; reason: 'empty' | 'malformed' | 'domain' };

/** Messages affichés pour chaque refus (en français, sans détail technique). */
export const EMAIL_CHECK_MESSAGES: Record<Exclude<EmailCheck, { ok: true }>['reason'], string> = {
  empty: 'Saisissez votre adresse électronique.',
  malformed: "L'adresse électronique saisie n'est pas valide.",
  domain: `Seules les adresses @${ALLOWED_EMAIL_DOMAIN} sont acceptées.`,
};

/**
 * Normalise (espaces, casse) et vérifie une adresse électronique ESTIN.
 * Ne dit rien de l'existence du compte : ce contrôle n'est pas une fuite d'information.
 */
export function checkEstinEmail(raw: unknown): EmailCheck {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return { ok: false, reason: 'empty' };
  }
  const email = raw.trim().toLowerCase();
  const at = email.lastIndexOf('@');
  if (email.length > MAX_EMAIL_LENGTH || at <= 0 || at === email.length - 1) {
    return { ok: false, reason: 'malformed' };
  }
  if (email.slice(at + 1) !== ALLOWED_EMAIL_DOMAIN) {
    return { ok: false, reason: 'domain' };
  }
  if (!ESTIN_EMAIL_PATTERN.test(email)) {
    return { ok: false, reason: 'malformed' };
  }
  return { ok: true, email };
}

/** Vrai si l'adresse est une adresse ESTIN valide. */
export function isEstinEmail(raw: unknown): boolean {
  return checkEstinEmail(raw).ok;
}
