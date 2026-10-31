import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { matchModulePage } from '@estin/shell-ui';
import { findModule } from '../../../../modules';

interface RouteProps {
  params: Promise<{ module: string; path?: string[] }>;
}

/** Résout `/<module>/<chemin…>` vers la page déclarée par le manifeste du module. */
async function resolvePage(props: RouteProps) {
  const { module: moduleId, path = [] } = await props.params;
  const manifest = findModule(moduleId);
  const match = manifest && matchModulePage(manifest, path);
  return match ? { manifest, ...match } : undefined;
}

export async function generateMetadata(props: RouteProps): Promise<Metadata> {
  const resolved = await resolvePage(props);
  return resolved ? { title: resolved.page.title } : {};
}

export default async function ModulePage(props: RouteProps) {
  const resolved = await resolvePage(props);
  if (!resolved) notFound();

  const { page, params } = resolved;
  const Component = page.component;
  return <Component params={params} />;
}
