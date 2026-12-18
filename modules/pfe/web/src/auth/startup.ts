import { sessionSecret, webOriginCheck, type StartupProblem } from './config';

type Env = Record<string, string | undefined>;

/**
 * Refuse de démarrer en production sans `PFE_WEB_SESSION_SECRET` (les cookies de session seraient
 * chiffrés avec le secret de développement, connu de tous) ou sans `PFE_WEB_ORIGIN` en `https://`
 * (voir `webOriginCheck` ; `http://localhost` est seulement signalé). Next.js garderait sinon le
 * serveur ouvert, en répondant 500 à chaque requête. Rien à vérifier pendant `next build`.
 */
export function checkStartup(
  env: Env = process.env,
  exit: (code: number) => never = process.exit,
): void {
  if (env['NEXT_PHASE'] === 'phase-production-build') return;
  const problems: StartupProblem[] = [];
  try {
    sessionSecret(env);
  } catch (error) {
    problems.push({ level: 'error', message: (error as Error).message });
  }
  const origin = webOriginCheck(env);
  if (origin) problems.push(origin);

  for (const problem of problems) {
    if (problem.level === 'warning') console.warn(`[pfe-web] ${problem.message}`);
    else console.error(`[pfe-web] Démarrage refusé : ${problem.message}`);
  }
  if (problems.some((problem) => problem.level === 'error')) exit(1);
}
