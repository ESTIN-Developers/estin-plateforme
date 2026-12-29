import { ErrorCode, moduleErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import type { ZodType } from 'zod';

export function litanException(
  status: number,
  code: string,
  message: string,
  detail?: Record<string, unknown>,
): ApiException {
  return new ApiException(status, moduleErrorCode('litan', code), message, detail);
}

export function notFound(entity: string, id?: string): ApiException {
  return ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, id ? { entity, id } : { entity });
}

export function parseOrThrow<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields = result.error.issues.map((issue) => ({
    path: issue.path.join('.') || '_root',
    message: issue.message,
  }));
  throw ApiException.fromCatalogue(ErrorCode.VALIDATION_FAILED, { fields });
}

export function parsePagination(query: { page?: string; pageSize?: string }) {
  const page = Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(query.pageSize ?? '25', 10) || 25));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export function handlePrismaError(err: unknown, conflictMessage = 'Doublon détecté.'): never {
  if (err instanceof ApiException) throw err;
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? (err as { code?: unknown }).code
      : undefined;
  if (code === 'P2002') {
    throw litanException(409, 'CONFLICT', conflictMessage);
  }
  if (code === 'P2003') {
    throw litanException(
      409,
      'IN_USE',
      'Cette ressource est utilisée ailleurs et ne peut pas être supprimée.',
    );
  }
  if (code === 'P2025') {
    throw ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND);
  }
  throw err;
}
