// Sceau design tokens — Tailwind CSS v3 only.
// On Tailwind v4, use sceau.css instead (this file is ignored there).
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,js,jsx,ts,tsx,vue,svelte}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Public Sans"', '"Helvetica Neue"', 'Arial', 'sans-serif'],
        ref: ['"Courier Prime"', '"Courier New"', 'monospace'], // PFE reference numbers only
      },
      colors: {
        page: '#F3F3F1',
        surface: '#FFFFFF',
        raised: '#EBEBE8',
        rule: { DEFAULT: '#D6D6D2', strong: '#6F6F6B' },
        text: { DEFAULT: '#171717', 2: '#4F4F4C' },
        muted: '#6B6B67',
        ink: { DEFAULT: '#1D3F8F', dark: '#132B63', tint: '#E4E9F5' },
        ok: { DEFAULT: '#1E6B3A', tint: '#E0EFE4' },
        warn: { DEFAULT: '#7A4A00', tint: '#FBEFD5' },
        error: { DEFAULT: '#B3261E', tint: '#F9E3E1' },
        focus: '#FFD32A',
        kraft: { DEFAULT: '#E3CFA2', dark: '#C9AF78' }, // dossier folder only
      },
      borderRadius: { xs: '2px', sm: '4px' },
      fontSize: {
        title: ['2.25rem', { lineHeight: '1.15' }],
        section: ['1.5rem', { lineHeight: '1.2' }],
        item: ['1.125rem', { lineHeight: '1.35' }],
        lead: ['1.1875rem', { lineHeight: '1.55' }],
      },
      transitionTimingFunction: { sceau: 'cubic-bezier(.22,1,.36,1)' },
    },
  },
  plugins: [],
};
