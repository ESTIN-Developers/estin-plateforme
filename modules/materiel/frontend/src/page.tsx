import type { ComponentType } from 'react';
import type { ModulePage, ModulePageProps } from '@estin/shell-ui';
import { LabFrame } from './lab/lab-frame';
import type { NavKey } from './lab/navigation';
import type { Permission } from './types';

/** Page du manifeste, dans le cadre du laboratoire (adhésion, navigation, droit exigé). */
export function labPage(
  path: string,
  title: string,
  section: NavKey,
  Component: ComponentType<ModulePageProps>,
  permission?: Permission,
): ModulePage {
  function LabPage({ params }: ModulePageProps) {
    return (
      <LabFrame title={title} section={section} permission={permission}>
        <Component params={params} />
      </LabFrame>
    );
  }
  return { path, title, component: LabPage };
}
