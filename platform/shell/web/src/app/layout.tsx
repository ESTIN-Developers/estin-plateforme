import '@estin/shell-ui/styles.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: { default: 'Plateforme ESTIN', template: '%s — Plateforme ESTIN' },
  description: "Plateforme intégrée de l'ESTIN",
};

/**
 * Racine commune. Deux mises en page en dessous :
 * - `(portail)` : page d'accueil publique et connexion (en-tête aux couleurs de l'ESTIN) ;
 * - `(coque)` : pages des modules, avec le menu latéral (`AppShell`).
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
