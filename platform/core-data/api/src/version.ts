import { readFileSync } from 'node:fs';

interface PackageJson {
  version?: string;
}

const packageJson = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as PackageJson;

/** Version du service, lue dans son `package.json` (même chemin en `src/` et en `dist/`). */
export const SERVICE_VERSION = packageJson.version ?? '0.0.0';
