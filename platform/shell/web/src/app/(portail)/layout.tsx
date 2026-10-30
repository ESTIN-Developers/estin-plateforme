import '../../portail/portail.css';
import type { ReactNode } from 'react';
import { PortalFrame } from '../../portail/portal-frame';

export default function PortalLayout({ children }: { children: ReactNode }) {
  return <PortalFrame>{children}</PortalFrame>;
}
