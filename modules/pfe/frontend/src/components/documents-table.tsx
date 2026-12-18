'use client';

import { Fragment, useRef, useState } from 'react';
import { Alert, Button, DataTable } from '../ui';
import { downloadDocument, type Person, type ProjectDocument } from '../api';
import { errorMessage } from '../errors';
import {
  DOCUMENT_TYPE_LABELS,
  formatDateTime,
  formatNumber,
  formatSize,
  personLabel,
} from '../format';
import { useFocusWhen } from '../submit-focus';

/**
 * Pièces d'un dossier (toutes les versions), avec leur téléchargement (accès contrôlé et journalisé
 * par l'API). `uploaderLabel` nomme l'auteur du dépôt : par défaut, un étudiant sans nom par son
 * identifiant (pages de l'étudiant) ; les pages de l'enseignant passent `nameLabel` (« — »).
 */
export function DocumentsTable({
  documents,
  uploaderLabel = personLabel,
}: {
  documents: ProjectDocument[];
  uploaderLabel?: (person: Person) => string;
}) {
  const [downloading, setDownloading] = useState<number | null>(null);
  // Erreur du dernier téléchargement, effacée dès qu'un nouveau téléchargement commence.
  const [downloadError, setDownloadError] = useState<string | null>(null);
  // Téléchargement refusé : focus sur le message (N-2) ; réussi, le bouton garde le focus.
  const errorRef = useRef<HTMLDivElement>(null);
  useFocusWhen(downloadError, errorRef);
  const download = async (item: ProjectDocument) => {
    setDownloadError(null);
    setDownloading(item.id);
    try {
      await downloadDocument(item.id);
    } catch (error) {
      setDownloadError(errorMessage(error));
    } finally {
      setDownloading(null);
    }
  };
  return (
    <>
      {downloadError && (
        <Alert tone="error" title="Le téléchargement n'a pas abouti" ref={errorRef}>
          {downloadError}
        </Alert>
      )}
      <DataTable<ProjectDocument>
        caption="Pièces du dossier"
        columns={[
          { key: 'type', header: 'Pièce', render: (row) => DOCUMENT_TYPE_LABELS[row.type] },
          {
            key: 'version',
            header: 'Version',
            align: 'right',
            render: (row) => formatNumber(row.version),
          },
          {
            key: 'fileName',
            header: 'Fichier',
            render: (row) => <FileName name={row.fileName} />,
          },
          {
            key: 'uploadedAt',
            header: 'Déposée le',
            nowrap: true,
            render: (row) => formatDateTime(row.uploadedAt),
          },
          { key: 'uploadedBy', header: 'Par', render: (row) => uploaderLabel(row.uploadedBy) },
          {
            key: 'size',
            header: 'Taille',
            nowrap: true,
            align: 'right',
            render: (row) => formatSize(row.size),
          },
          {
            key: 'download',
            header: 'Action',
            render: (row) => (
              <Button
                variant="secondary"
                size="sm"
                loading={downloading === row.id}
                aria-label={`Télécharger ${row.fileName}`}
                onClick={() => void download(row)}
              >
                Télécharger
              </Button>
            ),
          },
        ]}
        rows={documents}
        getRowKey={(row) => String(row.id)}
        emptyMessage="Aucune pièce déposée pour l'instant."
      />
    </>
  );
}

/**
 * Nom de fichier (`<cote>_<pièce>_v<version>.pdf`) qui peut passer à la ligne après chaque « _ »,
 * jamais ailleurs : la cote reste entière (UI-5) et le tableau tient à 1280 px avec une barre de
 * défilement classique (N-6).
 */
function FileName({ name }: { name: string }) {
  return name.split(/(?<=_)/).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      <span className="nobr">{part}</span>
    </Fragment>
  ));
}
