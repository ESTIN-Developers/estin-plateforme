import { Alert, PageHeader } from '@estin/shell-ui';

/** Application de l'équipe GIS (Go et React), hébergée hors de la plateforme. */
export const APP_URL =
  process.env['NEXT_PUBLIC_PFE_GIS_URL'] ?? 'https://pfe-estin-production.up.railway.app';

/**
 * L'application demande elle-même au serveur d'identité de P1 qui est connecté (client `pfe-gis`,
 * même session SSO) : aucun jeton ne passe par cette page ni par le navigateur.
 */
export const SIGN_IN_URL = `${APP_URL}/sign-in/platform`;

export function HomePage() {
  return (
    <>
      <PageHeader
        title="PFE (équipe GIS)"
        description="Gestion des projets de fin d’études, du sujet à la soutenance."
        actions={
          <a href={SIGN_IN_URL} target="_blank" rel="noopener noreferrer">
            Ouvrir dans un nouvel onglet
          </a>
        }
      />
      <Alert title="Application de l’équipe GIS">
        Elle a ses propres données et ses écrans sont en anglais. Si elle vous demande de vous
        connecter, ouvrez-la dans un nouvel onglet.
      </Alert>
      <iframe
        src={SIGN_IN_URL}
        title="Application PFE de l’équipe GIS"
        allow="identity-credentials-get"
        style={{
          display: 'block',
          width: '100%',
          height: 'calc(100vh - 8rem)',
          minHeight: '40rem',
          marginTop: 'var(--ds-space-4)',
          border: '1px solid var(--ds-color-border)',
        }}
      />
    </>
  );
}
