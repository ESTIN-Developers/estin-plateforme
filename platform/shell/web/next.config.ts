import type { NextConfig } from 'next';
import pkg from './package.json' with { type: 'json' };

/** Adresse de l'application NestJS hôte, vers laquelle la coque relaie /api/* en développement. */
const apiUrl = process.env.API_URL ?? 'http://localhost:3333';
/** Mock du référentiel de P2 (Prism), tant que le noyau n'est pas servi par l'application hôte. */
const coreDataUrl = process.env.CORE_DATA_URL ?? 'http://localhost:4010';

const config: NextConfig = {
  reactStrictMode: true,
  // Paquets de l'espace de travail (design system, pages des modules) livrés en TypeScript source.
  transpilePackages: Object.keys(pkg.dependencies).filter((name) => name.startsWith('@estin/')),
  async rewrites() {
    // Derrière Caddy, /api/* n'arrive jamais ici ; sans Caddy (pnpm dev), la coque relaie vers l'API.
    return [
      { source: '/api/v1/core-data/:path*', destination: `${coreDataUrl}/api/v1/core-data/:path*` },
      { source: '/api/:path*', destination: `${apiUrl}/api/:path*` },
    ];
  },
};

export default config;
