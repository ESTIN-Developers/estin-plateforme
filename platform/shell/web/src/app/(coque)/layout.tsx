import type { ReactNode } from 'react';
import { ShellFrame } from '../../components/shell-frame';
import { navigation } from '../../modules';

/** Mise en page des pages de modules : en-tête, menu des modules, contenu. */
export default function ShellLayout({ children }: { children: ReactNode }) {
  return <ShellFrame navigation={navigation()}>{children}</ShellFrame>;
}
