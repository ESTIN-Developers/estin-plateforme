'use client';

import { useState } from 'react';
import { formatDateTime } from '../lib/format';
import { formatSize, type PdfVersion } from '../lib/pdf';
import type { Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { Loaded } from './page-states';
import styles from './ui.module.css';

/**
 * Lien de téléchargement direct : la coque relaie le fichier en flux avec la session, le navigateur
 * l'enregistre sans que la page le charge.
 */
function VersionLine({
  version,
  href,
  uploader,
}: {
  version: PdfVersion;
  href: string;
  uploader: string;
}) {
  return (
    <>
      <p className={styles.text}>
        <a href={href} aria-label={`Télécharger ${version.fileName} (version ${version.version})`}>
          {version.fileName}
        </a>
      </p>
      <p className={styles.muted}>
        Version {version.version} · {formatSize(version.size)} · déposé le{' '}
        {formatDateTime(version.createdAt)} par {uploader}
      </p>
    </>
  );
}

interface Paths {
  session: Session;
  /** Route qui liste toutes les versions, de la plus récente à la plus ancienne. */
  listPath: string;
  contentPath: (versionId: string) => string;
}

/** Lu à l'ouverture seulement. */
function History({ session, count, listPath, contentPath }: Paths & { count: number }) {
  const [open, setOpen] = useState(false);
  const versions = useApi<List<PdfVersion>>(open ? listPath : null);
  const name = useNames(session, versions.data?.items.map((version) => version.uploadedBy) ?? []);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Historique des versions ({count})</summary>
      {open && (
        <Loaded resource={versions}>
          {({ items }) => (
            <ul className={styles.list}>
              {items.map((version) => (
                <li key={version.id}>
                  <VersionLine
                    version={version}
                    href={contentPath(version.id)}
                    uploader={name(version.uploadedBy)}
                  />
                </li>
              ))}
            </ul>
          )}
        </Loaded>
      )}
    </details>
  );
}

/** Dernière version déposée et, s'il y en a eu d'autres, leur historique. */
export function PdfVersions({ latest, ...paths }: Paths & { latest: PdfVersion }) {
  const name = useNames(paths.session, [latest.uploadedBy]);
  return (
    <>
      <VersionLine
        version={latest}
        href={paths.contentPath(latest.id)}
        uploader={name(latest.uploadedBy)}
      />
      {latest.version > 1 && <History key={latest.id} count={latest.version} {...paths} />}
    </>
  );
}
