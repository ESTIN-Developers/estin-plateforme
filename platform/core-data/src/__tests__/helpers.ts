// Outils communs aux tests : chemins du paquet et validation par les schémas du contrat publié.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseYaml } from '@redocly/openapi-core';
import { Ajv2020 } from 'ajv/dist/2020.js';

export const packageRoot = join(import.meta.dirname, '..', '..');

export const readData = <T = Record<string, unknown>>(name: string): T[] =>
  JSON.parse(readFileSync(join(packageRoot, 'data', `${name}.json`), 'utf8')) as T[];

/** Lance un script Node du paquet ; renvoie la sortie, lève une erreur si le code de sortie ≠ 0. */
export const runScript = (script: string, ...args: string[]): string =>
  execFileSync(process.execPath, [join(packageRoot, script), ...args], {
    cwd: packageRoot,
    encoding: 'utf8',
  });

const contract = parseYaml(
  readFileSync(join(packageRoot, 'contracts', 'referentiel.openapi.yaml'), 'utf8'),
) as {
  components: { schemas: Record<string, unknown> };
};
const CONTRACT_ID = 'https://estin.test/core-data/referentiel.openapi.json';
// Formats (date, email) non vérifiés : les motifs et types le sont.
const ajv = new Ajv2020({ allErrors: true, strict: false, validateFormats: false });
ajv.addSchema({ $id: CONTRACT_ID, components: contract.components });

/** Liste des erreurs de validation d'une valeur contre components/schemas/<name> (vide si conforme). */
export function schemaErrors(name: string, value: unknown): string[] {
  const validate = ajv.getSchema(`${CONTRACT_ID}#/components/schemas/${name}`);
  if (!validate) throw new Error(`Schéma inconnu : ${name}`);
  return validate(value)
    ? []
    : (validate.errors ?? []).map((e) => `${e.instancePath} ${e.message}`);
}
