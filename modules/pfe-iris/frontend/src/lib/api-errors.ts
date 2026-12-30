import { ApiClientError } from '@estin/shell-ui';

export type FieldErrors = Record<string, string>;

interface RawFieldError {
  path?: unknown;
  message?: unknown;
}

export function extractFieldErrors(error: unknown): FieldErrors {
  if (!(error instanceof ApiClientError)) return {};
  const detail = error.detail;
  if (!detail || typeof detail !== 'object' || !('fields' in detail)) return {};
  const fields = (detail as { fields?: unknown }).fields;
  if (!Array.isArray(fields)) return {};

  const map: FieldErrors = {};
  for (const item of fields as RawFieldError[]) {
    if (typeof item?.path === 'string' && typeof item?.message === 'string') {
      map[item.path] = item.message;
    }
  }
  return map;
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error && error.message.trim().length > 0) return error.message;
  return 'Une erreur inattendue est survenue.';
}
