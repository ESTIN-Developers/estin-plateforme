import type { NextConfig } from 'next';
import pkg from './package.json' with { type: 'json' };

const config: NextConfig = {
  reactStrictMode: true,
  // Paquets de l'espace de travail (design system, pages des modules) livrés en TypeScript source.
  transpilePackages: Object.keys(pkg.dependencies).filter((name) => name.startsWith('@estin/')),
};

export default config;
