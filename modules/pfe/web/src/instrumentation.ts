/**
 * Au démarrage du serveur (Node.js) : vérifications de `./auth/startup`. Le module n'est chargé que
 * sous Node.js, seul environnement où il a un sens (`process.exit`).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { checkStartup } = await import('./auth/startup');
    checkStartup();
  }
}
