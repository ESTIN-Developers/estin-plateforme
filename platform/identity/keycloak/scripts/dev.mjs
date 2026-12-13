// Keycloak de développement, lancé par `pnpm dev` (cible Nx `dev`) avec le realm et le thème de P1.
// Conteneur podman ou docker, supprimé à l'arrêt (aucune donnée conservée : le realm est réimporté
// à chaque démarrage). Rien à configurer ; variables facultatives :
//   KEYCLOAK_IMAGE (quay.io/keycloak/keycloak:26.8.1), KEYCLOAK_PORT (8080),
//   KEYCLOAK_CONTAINER_RUNTIME (podman ou docker ; détecté sinon).
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const IMAGE = process.env.KEYCLOAK_IMAGE ?? 'quay.io/keycloak/keycloak:26.8.1';
const PORT = process.env.KEYCLOAK_PORT ?? '8080';
const NAME = 'estin-keycloak-dev';
const root = fileURLToPath(new URL('..', import.meta.url));
const log = (message) => console.log(`[keycloak] ${message}`);

async function alreadyRunning() {
  try {
    const res = await fetch(
      `http://localhost:${PORT}/realms/estin/.well-known/openid-configuration`,
      {
        signal: AbortSignal.timeout(1500),
      },
    );
    return res.ok;
  } catch {
    return false;
  }
}

function findRuntime() {
  const candidates = process.env.KEYCLOAK_CONTAINER_RUNTIME
    ? [process.env.KEYCLOAK_CONTAINER_RUNTIME]
    : ['podman', 'docker'];
  return candidates.find((cmd) => spawnSync(cmd, ['--version'], { stdio: 'ignore' }).status === 0);
}

if (await alreadyRunning()) {
  log(`déjà disponible sur http://localhost:${PORT}/realms/estin : rien à démarrer.`);
  process.exit(0);
}

const runtime = findRuntime();
if (!runtime) {
  log(
    'ni podman ni docker trouvé : Keycloak non démarré (la connexion répondra « indisponible »).',
  );
  process.exit(0); // ne pas faire échouer le reste de `pnpm dev`
}

// Volumes en lecture seule ; « z » : étiquette SELinux (Fedora…), ignorée ailleurs.
const mount = (from, to) => ['-v', `${root}${from}:${to}:ro,z`];
spawnSync(runtime, ['rm', '-f', NAME], { stdio: 'ignore' });
log(`démarrage avec ${runtime} (${IMAGE}) sur http://localhost:${PORT} — console : admin / admin`);
const child = spawn(
  runtime,
  [
    'run',
    '--rm',
    '--name',
    NAME,
    '-p',
    `${PORT}:8080`,
    '-e',
    'KC_BOOTSTRAP_ADMIN_USERNAME=admin',
    '-e',
    'KC_BOOTSTRAP_ADMIN_PASSWORD=admin',
    ...mount('import', '/opt/keycloak/data/import'),
    ...mount('themes/estin', '/opt/keycloak/themes/estin'),
    IMAGE,
    'start-dev',
    '--import-realm',
  ],
  { stdio: 'inherit' },
);

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    log('arrêt…');
    spawnSync(runtime, ['stop', '-t', '5', NAME], { stdio: 'ignore' });
    child.kill(signal);
  });
}
child.on('exit', (code) => process.exit(stopping ? 0 : (code ?? 0)));
