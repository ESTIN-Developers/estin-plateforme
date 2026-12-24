import type { ModulePage as ShellModulePage } from '@estin/shell-ui';
import { getCurrentUser } from '@estin/identity-web/next';
import { pfePath, PATHS } from '../paths';
import { Alert, PageHeader, pageAllows, type ModulePage, type ModulePageProps } from '../ui';
import { spaceOf } from './space';
import { SpaceNav } from './space-nav';

/**
 * Page du module telle que la coque l'affiche : composant serveur qui lit les rôles de la session
 * (P1), montre les pages de l'espace, et ne rend pas une page réservée à d'autres rôles (N-1, ni
 * données, ni actions). L'API vérifie de toute façon chaque appel.
 */
export function withSpace(page: ModulePage): ShellModulePage {
  const Page = page.component;
  async function SpacePage(props: ModulePageProps) {
    const roles = (await getCurrentUser())?.roles ?? [];
    const space = spaceOf(roles);
    return (
      <>
        {space && <SpaceNav space={space} currentPath={pfePath(page.path)} />}
        {space && pageAllows(page, roles) ? (
          <Page {...props} />
        ) : (
          <AccessDenied inModule={!!space} />
        )}
      </>
    );
  }
  return { path: page.path, title: page.title, component: SpacePage };
}

function AccessDenied({ inModule }: { inModule: boolean }) {
  return (
    <>
      <PageHeader title="Vous n'avez pas accès à cette page" />
      <Alert tone="warning">
        {inModule ? (
          <>
            Elle est réservée à un autre rôle. <a href={PATHS.home}>Revenir à mon espace</a>
          </>
        ) : (
          "Votre compte n'a aucun rôle dans la gestion des PFE. Adressez-vous à la scolarité."
        )}
      </Alert>
    </>
  );
}
