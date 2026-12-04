/** @type {import('tailwindcss').Config} */
export default {
  // File generators, page previews and the design system work with
  // Office/PDF markup and design tokens, never
  // Tailwind classes. Their LaTeX command and OOXML names (overline, table,
  // underline…) would otherwise be picked up as utilities and grow the
  // startup stylesheet.
  content: [
    './index.html',
    './src/**/*.{html,js}',
    '!./src/app/ui/files/generators/**',
    '!./src/app/ui/files/previews/**',
    '!./src/app/ui/files/design/**',
    '!./src/shared/files/generators/**',
    '!./src/shared/files/design/**'
  ],
  darkMode: 'class',
  // hover: utilities only apply where a pointer can hover: a tapped button on a touch screen no longer keeps
  // its hover colour (scripts/postcss-hover-only.mjs does the same for the hand-written CSS).
  future: {
    hoverOnlyWhenSupported: true
  },
  safelist: [
    'hidden',
    'block',
    'inline-block',
    'inline-flex',
    'flex',
    'grid',
    'visible',
    'invisible',
    'opacity-0',
    'opacity-100',
    'translate-x-0',
    'translate-x-full',
    '-translate-x-full',
    'translate-y-0',
    'translate-y-full',
    '-translate-y-full'
  ],
  theme: {
    extend: {}
  },
  plugins: []
};
