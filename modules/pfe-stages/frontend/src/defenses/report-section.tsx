'use client';

import { useId } from 'react';
import { apiPath } from '../lib/paths';
import type { Session } from '../lib/session';
import { PdfUpload } from '../ui/pdf-upload';
import { PdfVersions } from '../ui/pdf-versions';
import styles from '../ui/ui.module.css';
import { isPresident } from './labels';
import type { Defense } from './types';

/** Rapport (PV) de soutenance : le président du jury le dépose une fois la soutenance tenue. */
export function ReportSection({
  session,
  defense,
  onUploaded,
}: {
  session: Session;
  defense: Defense;
  onUploaded: () => void;
}) {
  const headingId = useId();
  const { status, report } = defense;
  const expected = status === 'held' || status === 'report_submitted';
  const base = apiPath(`/defenses/${defense.id}/reports`);
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <h2 id={headingId}>Rapport de soutenance</h2>
      {report ? (
        <PdfVersions
          session={session}
          latest={report}
          listPath={base}
          contentPath={(versionId) => `${base}/${versionId}/content`}
        />
      ) : (
        <p className={styles.text}>
          {status === 'scheduled'
            ? 'Le président du jury le dépose une fois la soutenance tenue.'
            : 'Le président du jury ne l’a pas encore déposé.'}
        </p>
      )}
      {status === 'archived' && (
        <p className={styles.muted}>Dossier archivé : le rapport ne peut plus être remplacé.</p>
      )}
      {expected && isPresident(defense, session.personId) && (
        <PdfUpload
          label={`Rapport de soutenance : ${report ? 'nouvelle version' : 'fichier'}`}
          hint="L’étudiant et l’encadrant sont prévenus."
          submitLabel="Déposer le rapport"
          variant={report ? 'secondary' : 'primary'}
          path={base}
          onUploaded={onUploaded}
        />
      )}
    </section>
  );
}
