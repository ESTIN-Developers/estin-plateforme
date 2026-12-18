import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // `next dev` n'écrit pas de fichier AGENTS.md dans le paquet.
  agentRules: false,
  // Pages du module livrées en TypeScript source par l'espace de travail.
  transpilePackages: ['@estin/pfe-frontend'],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // Boutons de connexion et de déconnexion : jamais dans le cadre d'un autre site.
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default config;
