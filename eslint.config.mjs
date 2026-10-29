// Configuration ESLint de l'espace de travail — propriété de P3.
// Les tags Nx et les règles de frontières sont documentés dans
// platform/shell/docs/frontieres-nx.md.
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import nx from '@nx/eslint-plugin';
import nextPlugin from '@next/eslint-plugin-next';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

const workspaceRoot = import.meta.dirname;

// Un dossier modules/<nom>/ = un module métier = un tag scope:<nom>.
// Les contraintes sont générées : rien à modifier ici quand une équipe crée son module.
const moduleNames = existsSync(join(workspaceRoot, 'modules'))
  ? readdirSync(join(workspaceRoot, 'modules'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
  : [];

const moduleConstraints = moduleNames.map((name) => ({
  sourceTag: `scope:${name}`,
  onlyDependOnLibsWithTags: [`scope:${name}`, 'scope:platform'],
}));

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/coverage/**',
      '**/next-env.d.ts',
      '.nx/**',
      // Gabarit copié par `pnpm module:creer` : contient des marqueurs __MODULE__.
      'platform/shell/template/**',
    ],
  },
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    languageOptions: {
      globals: { ...globals.node },
    },
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx', '**/*.mjs', '**/*.cjs'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: false,
          allow: [],
          depConstraints: [
            // Applications hôtes de la coque : elles assemblent le socle et les modules.
            {
              sourceTag: 'scope:host',
              onlyDependOnLibsWithTags: ['scope:platform', 'scope:module'],
            },
            // Socle (P1, P2, P3) : ne dépend jamais d'un module métier ni d'une application hôte.
            {
              sourceTag: 'scope:platform',
              onlyDependOnLibsWithTags: ['scope:platform'],
            },
            // Module métier : uniquement le socle et ses propres paquets…
            {
              sourceTag: 'scope:module',
              onlyDependOnLibsWithTags: ['scope:module', 'scope:platform'],
            },
            // … et jamais les paquets d'un autre module (une contrainte par dossier modules/<nom>).
            ...moduleConstraints,
            // Un frontend n'embarque jamais de code serveur, et inversement.
            {
              sourceTag: 'type:frontend',
              notDependOnLibsWithTags: ['type:backend'],
            },
            {
              sourceTag: 'type:backend',
              notDependOnLibsWithTags: ['type:frontend', 'type:ui'],
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  // Frontend React (coque, design system, pages des modules).
  {
    files: ['**/*.tsx'],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { globals: { ...globals.browser } },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: ['platform/shell/web/**/*.{ts,tsx}'],
    plugins: { '@next/next': nextPlugin },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
    },
    settings: { next: { rootDir: 'platform/shell/web/' } },
  },
  prettier,
];
