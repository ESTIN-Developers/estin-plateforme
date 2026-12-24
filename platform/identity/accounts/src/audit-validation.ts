import { ACCOUNT_AUDIT_ACTIONS, isAccountAuditAction } from './audit.js';
import type { ListAuditEventsQuery } from './audit-store.js';
import {
  FieldErrors,
  integer,
  rejectUnknown,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
} from './account-validation.js';

const PERSON_ID_PATTERN = /^(etu|ens|adm|tst)-[0-9]{4}$/;
const ALLOWED_KEYS = ['actor', 'target', 'action', 'from', 'to', 'page', 'pageSize'] as const;

function personId(
  query: Record<string, unknown>,
  key: 'actor' | 'target',
  errors: FieldErrors,
): string | undefined {
  const raw = query[key];
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || !PERSON_ID_PATTERN.test(raw)) {
    errors.add(
      `query.${key}`,
      'FORMAT',
      `Identifiant attendu (etu-0001, ens-0001, adm-0001 ou tst-0001) pour « ${key} ».`,
    );
    return undefined;
  }
  return raw;
}

function dateTime(
  query: Record<string, unknown>,
  key: 'from' | 'to',
  errors: FieldErrors,
): string | undefined {
  const raw = query[key];
  if (raw === undefined) return undefined;
  const parsed = typeof raw === 'string' ? Date.parse(raw) : Number.NaN;
  if (!Number.isFinite(parsed)) {
    errors.add(`query.${key}`, 'FORMAT', `Date ISO 8601 attendue pour « ${key} ».`);
    return undefined;
  }
  return new Date(parsed).toISOString();
}

/**
 * Paramètres de `GET /identity/audit-events` : `actor`, `target`, `action`,
 * `from`, `to` (bornes incluses), `page` (≥ 1), `pageSize` (1 à 100).
 * Tout paramètre inconnu est refusé, comme un champ inconnu dans un corps JSON.
 */
export function validateListAuditEventsQuery(query: Record<string, unknown>): ListAuditEventsQuery {
  const errors = new FieldErrors();
  rejectUnknown(query, ALLOWED_KEYS, errors);

  const actor = personId(query, 'actor', errors);
  const target = personId(query, 'target', errors);

  let action: ListAuditEventsQuery['action'];
  const rawAction = query['action'];
  if (rawAction !== undefined) {
    if (isAccountAuditAction(rawAction)) {
      action = rawAction;
    } else {
      errors.add(
        'query.action',
        'FORMAT',
        `Action attendue : ${ACCOUNT_AUDIT_ACTIONS.join(', ')}.`,
      );
    }
  }

  const from = dateTime(query, 'from', errors);
  const to = dateTime(query, 'to', errors);
  if (from !== undefined && to !== undefined && Date.parse(from) > Date.parse(to)) {
    errors.add('query.from', 'RANGE', '« from » ne doit pas être postérieur à « to ».');
  }

  const page = integer(query['page'], 'query.page', 1, 1, 10_000, errors);
  const pageSize = integer(
    query['pageSize'],
    'query.pageSize',
    DEFAULT_PAGE_SIZE,
    1,
    MAX_PAGE_SIZE,
    errors,
  );
  errors.throwIfAny();
  return {
    ...(actor ? { actor } : {}),
    ...(target ? { target } : {}),
    ...(action ? { action } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    page,
    pageSize,
  };
}
