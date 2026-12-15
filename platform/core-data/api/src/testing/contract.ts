import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Ajv2020, type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';
import { parse } from 'yaml';

interface OpenApiDocument {
  readonly components: {
    readonly schemas: Record<string, unknown>;
  };
}

const CONTRACT_PATH = fileURLToPath(
  new URL('../../../contracts/source/referentiel.openapi.yaml', import.meta.url),
);
const IMPORT_FRAGMENT_PATH = fileURLToPath(
  new URL('../../../docs/openapi-import.fragment.yaml', import.meta.url),
);
const ERROR_SCHEMA_PATH = fileURLToPath(
  new URL('../../../../../platform/shell/errors/error.schema.json', import.meta.url),
);

const document = parse(readFileSync(CONTRACT_PATH, 'utf8')) as OpenApiDocument;
const importFragment = parse(readFileSync(IMPORT_FRAGMENT_PATH, 'utf8')) as OpenApiDocument;

/**
 * Réécrit les `$ref` OpenAPI (`#/components/schemas/X`) vers des `$defs` JSON Schema, pour que
 * chaque réponse puisse être validée par AJV sans résoudre le document OpenAPI entier.
 */
function rewriteRefs(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(rewriteRefs);
  }
  if (node === null || typeof node !== 'object') {
    return node;
  }
  const input = node as Record<string, unknown>;
  const reference = input['$ref'];
  if (typeof reference === 'string' && reference.startsWith('#/components/schemas/')) {
    return { $ref: `#/$defs/${reference.slice('#/components/schemas/'.length)}` };
  }
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    output[key] = rewriteRefs(value);
  }
  return output;
}

/**
 * Ferme les objets : `additionalProperties: false` partout où le contrat déclare `properties`.
 * C'est ce qui fait échouer un test si un champ non déclaré apparaît dans une réponse.
 */
function strictify(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(strictify);
  }
  if (node === null || typeof node !== 'object') {
    return node;
  }
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    output[key] = strictify(value);
  }
  if (
    output['type'] === 'object' &&
    output['properties'] !== undefined &&
    output['additionalProperties'] === undefined
  ) {
    output['additionalProperties'] = false;
  }
  return output;
}

const definitions = Object.fromEntries(
  Object.entries({
    ...document.components.schemas,
    ...importFragment.components.schemas,
  })
    .filter(([name]) => name !== 'Error')
    .map(([name, schema]) => [name, strictify(rewriteRefs(schema))]),
);

const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
const cache = new Map<string, ValidateFunction>();

function compile(schema: unknown, key: string): ValidateFunction {
  const cached = cache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const root = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $defs: definitions,
    ...(typeof schema === 'string'
      ? { $ref: `#/$defs/${schema}` }
      : (strictify(rewriteRefs(schema)) as Record<string, unknown>)),
  };
  const validator = ajv.compile(root);
  cache.set(key, validator);
  return validator;
}

export interface ValidationResult {
  readonly valid: boolean;
  readonly errors: ErrorObject[] | null | undefined;
}

/** Valide un corps contre un schéma nommé du contrat (`StudentPage`, `Room`…). */
export function validateSchema(name: string, body: unknown): ValidationResult {
  const validator = compile(name, `schema:${name}`);
  const valid = validator(body) as boolean;
  return { valid, errors: validator.errors };
}

/** Valide un corps contre un schéma inline (les listes `departments` et `academic-years`). */
export function validateInline(schema: unknown, body: unknown): ValidationResult {
  const validator = compile(schema, `inline:${JSON.stringify(schema)}`);
  const valid = validator(body) as boolean;
  return { valid, errors: validator.errors };
}

const errorValidator = ajv.compile(
  JSON.parse(readFileSync(ERROR_SCHEMA_PATH, 'utf8')) as Record<string, unknown>,
);

/** Valide une erreur contre `platform/shell/errors/error.schema.json`. */
export function validateError(body: unknown): ValidationResult {
  const valid = errorValidator(body) as boolean;
  return { valid, errors: errorValidator.errors };
}

export const DEPARTMENT_LIST_SCHEMA = {
  type: 'object',
  required: ['data'],
  properties: {
    data: { type: 'array', items: { $ref: '#/components/schemas/Department' } },
  },
};

export const ACADEMIC_YEAR_LIST_SCHEMA = {
  type: 'object',
  required: ['data'],
  properties: {
    data: { type: 'array', items: { $ref: '#/components/schemas/AcademicYear' } },
  },
};
