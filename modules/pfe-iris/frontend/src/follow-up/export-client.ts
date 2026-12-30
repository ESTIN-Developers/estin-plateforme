import { ApiClientError } from '@estin/shell-ui';
import type { ExportFilters, ExportFormat, ExportReportType } from './types';

function isErrorShape(body: unknown): body is {
  code: string;
  message: string;
  detail?: Record<string, unknown> | null;
} {
  return (
    typeof body === 'object' &&
    body !== null &&
    typeof (body as { code?: unknown }).code === 'string' &&
    typeof (body as { message?: unknown }).message === 'string'
  );
}

function extractFileName(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;
  const match = disposition.match(/filename="?([^";]+)"?/i);
  return match?.[1]?.trim() || fallback;
}

export async function downloadExport(
  reportType: ExportReportType,
  format: ExportFormat,
  filters: ExportFilters = {},
): Promise<string> {
  const params = new URLSearchParams({ format });
  if (filters.academicYearId) params.set('academicYearId', filters.academicYearId);
  if (filters.status) params.set('status', filters.status);
  if (filters.departmentId) params.set('departmentId', filters.departmentId);
  if (filters.complete !== undefined && filters.complete !== '') {
    params.set('complete', String(filters.complete));
  }
  if (filters.q) params.set('q', filters.q);

  let response: Response;
  try {
    response = await fetch(
      `/api/v1/pfe-iris/exports/${encodeURIComponent(reportType)}?${params.toString()}`,
      {
        method: 'GET',
        headers: {
          Accept:
            format === 'pdf'
              ? 'application/pdf, application/json'
              : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/json',
        },
      },
    );
  } catch {
    throw new ApiClientError(0, {
      code: 'SERVICE_UNAVAILABLE',
      message: 'Le serveur est injoignable. Vérifiez votre connexion et réessayez.',
      detail: null,
    });
  }

  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined);
    throw new ApiClientError(
      response.status,
      isErrorShape(body)
        ? { code: body.code, message: body.message, detail: body.detail ?? null }
        : { code: 'INTERNAL_ERROR', message: "Impossible de générer l'export.", detail: null },
    );
  }

  const blob = await response.blob();
  const fileName = extractFileName(
    response.headers.get('content-disposition'),
    `pfe-iris_${reportType}.${format}`,
  );
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  return fileName;
}
