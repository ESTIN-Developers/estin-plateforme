import '@estin/shell-ui/styles.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ShellFrame } from '../components/shell-frame';
import { navigation } from '../modules';

export const metadata: Metadata = {
  title: { default: 'Plateforme ESTIN', template: '%s — Plateforme ESTIN' },
  description: "Plateforme intégrée de l'ESTIN",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body>
        <ShellFrame navigation={navigation()}>{children}</ShellFrame>
      </body>
    </html>
  );
}
