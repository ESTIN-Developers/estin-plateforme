'use client';

import { useState } from 'react';
import { Alert, Button } from '@estin/shell-ui';
import { getErrorMessage } from '../lib/api-errors';
import styles from '../ui/ui.module.css';
import { downloadExport } from './export-client';
import type { ExportFilters, ExportFormat, ExportReportType } from './types';

export function ExportBar({
  reportType,
  filters = {},
  label = 'Exporter la sélection filtrée',
}: {
  reportType: ExportReportType;
  filters?: ExportFilters;
  label?: string;
}) {
  const [loadingFormat, setLoadingFormat] = useState<ExportFormat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleExport = async (format: ExportFormat) => {
    setLoadingFormat(format);
    setError(null);
    setSuccess(null);
    try {
      const fileName = await downloadExport(reportType, format, filters);
      setSuccess(`Export téléchargé : ${fileName}`);
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    } finally {
      setLoadingFormat(null);
    }
  };

  return (
    <div
      style={{
        marginBottom: 'var(--ds-space-4)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--ds-space-2)',
      }}
    >
      <div className={styles['actions']}>
        <span className={styles['cardMeta']}>{label} :</span>
        <Button
          variant="secondary"
          size="sm"
          disabled={loadingFormat !== null}
          onClick={() => void handleExport('xlsx')}
        >
          {loadingFormat === 'xlsx' ? 'Export XLSX…' : 'Exporter XLSX'}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={loadingFormat !== null}
          onClick={() => void handleExport('pdf')}
        >
          {loadingFormat === 'pdf' ? 'Export PDF…' : 'Exporter PDF'}
        </Button>
      </div>
      {error && (
        <Alert tone="warning" title="Export impossible">
          {error}
        </Alert>
      )}
      {success && (
        <Alert tone="success" title="Export généré">
          {success}
        </Alert>
      )}
    </div>
  );
}
