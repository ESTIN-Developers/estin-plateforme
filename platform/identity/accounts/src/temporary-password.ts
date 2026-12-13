import { randomInt } from 'node:crypto';

// Sans caractères ambigus (0/O, 1/l/I) : le mot de passe est dicté ou recopié par l'administrateur.
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '-_.!?';
const ALL = LOWER + UPPER + DIGITS + SYMBOLS;

export const TEMPORARY_PASSWORD_LENGTH = 16;

/**
 * Mot de passe provisoire (A1-02) : 16 caractères tirés par un générateur cryptographique,
 * au moins une minuscule, une majuscule, un chiffre et un symbole. Keycloak impose de le changer
 * à la première connexion ; il n'est jamais journalisé ni stocké par P1.
 */
export function generateTemporaryPassword(length = TEMPORARY_PASSWORD_LENGTH): string {
  const pick = (alphabet: string) => alphabet.charAt(randomInt(alphabet.length));
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(SYMBOLS)];
  while (chars.length < length) {
    chars.push(pick(ALL));
  }
  // Mélange de Fisher-Yates.
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j] as string, chars[i] as string];
  }
  return chars.join('');
}
