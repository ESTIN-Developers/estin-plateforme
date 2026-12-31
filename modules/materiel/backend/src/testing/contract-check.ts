import { readFileSync } from 'node:fs';
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import { parse } from 'yaml';

const CONTRACT = new URL('../../../contracts/openapi.yaml', import.meta.url);
const ERRORS = new URL('../../../../../platform/shell/errors/error.schema.json', import.meta.url);

interface Contract {
  paths: Record<string, Record<string, { responses: Record<string, Response> }>>;
}
interface Response {
  $ref?: string;
  content?: { 'application/json': { schema: object } };
}

const contract = parse(readFileSync(CONTRACT, 'utf8')) as Contract;
const ajv = new Ajv2020({ strict: false, validateFormats: false, allErrors: true });
ajv.addSchema(contract, 'contract');
const validateError = ajv.compile(JSON.parse(readFileSync(ERRORS, 'utf8')) as object);

const operations = Object.entries(contract.paths)
  .map(([path, item]) => ({
    item,
    fixed: !path.includes('{'),
    pattern: new RegExp(`^${path.replace(/\{\w+\}/g, '[^/]+')}$`),
    pointer: path.replaceAll('~', '~0').replaceAll('/', '~1'),
  }))
  // Un chemin fixe (`/loans/mine`) l'emporte sur un chemin paramétré (`/loans/{id}`).
  .sort((a, b) => Number(b.fixed) - Number(a.fixed));

const validators = new Map<string, ValidateFunction>();

/** Échoue si le statut n'est pas prévu par le contrat ou si le corps ne suit pas son schéma. */
export function checkResponse(
  method: string,
  path: string,
  response: { status: number; body: unknown },
): void {
  const pathname = `/api/v1/materiel${path.split('?')[0]}`;
  const operation = operations.find(({ pattern, item }) => pattern.test(pathname) && item[method]);
  if (!operation) throw new Error(`Route absente du contrat : ${method} ${pathname}`);
  const where = `${method.toUpperCase()} ${pathname} → ${response.status}`;
  const expected = operation.item[method]?.responses[String(response.status)];
  if (!expected) {
    throw new Error(`${where} : statut absent du contrat (${JSON.stringify(response.body)})`);
  }
  let validate: ValidateFunction | undefined;
  if (expected.$ref) validate = validateError;
  else if (expected.content) {
    const key = `contract#/paths/${operation.pointer}/${method}/responses/${response.status}/content/application~1json/schema`;
    validate = validators.get(key) ?? ajv.compile({ $ref: encodeURI(key) });
    validators.set(key, validate);
  }
  if (validate && !validate(response.body)) {
    throw new Error(
      `${where} : ${ajv.errorsText(validate.errors)} — ${JSON.stringify(response.body)}`,
    );
  }
}
