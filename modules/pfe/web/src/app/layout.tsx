import '@estin/pfe-frontend/sceau.css';
import type { Metadata } from 'next';
import { Courier_Prime, Public_Sans } from 'next/font/google';
import type { ReactNode } from 'react';

const publicSans = Public_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-public-sans',
  display: 'swap',
});
const courierPrime = Courier_Prime({
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-courier-prime',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'Gestion des PFE · ESTIN', template: '%s · Gestion des PFE' },
  description:
    'Plateforme de gestion des projets de fin d’études\u00a0: sujets, candidatures, dossiers et soutenances',
  icons: { icon: { url: '/logos/pfe-icone.svg', type: 'image/svg+xml' } },
};

/**
 * Racine : polices de l'ancienne application (variables lues par `sceau.css`) et feuille de style
 * du kit. Deux coquilles en dessous : `Espace` (pages `/pfe`, `pfe/layout.tsx`) et `PublicFrame`
 * (connexion, accès refusé, page introuvable).
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" className={`${publicSans.variable} ${courierPrime.variable}`}>
      <body>{children}</body>
    </html>
  );
}
