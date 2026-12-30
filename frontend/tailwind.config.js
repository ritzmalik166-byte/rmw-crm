const plugin = require('tailwindcss/plugin');
const { light, night, colorsFor, surfaceWhite } = require('./lib/themeColors');

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ['selector', 'html[data-theme="dark"]'],
  content: ['./app/**/*.{js,jsx}', './components/**/*.{js,jsx}', './providers/**/*.{js,jsx}'],
  theme: {
    container: { center: true, padding: '1rem' },
    extend: {
      fontFamily: { sans: ['var(--font-sans)', 'system-ui', 'sans-serif'] },
      colors: {
        border: 'hsl(var(--border))', input: 'hsl(var(--input))', ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))', foreground: 'hsl(var(--foreground))',
        primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' },
        secondary: { DEFAULT: 'hsl(var(--secondary))', foreground: 'hsl(var(--secondary-foreground))' },
        destructive: { DEFAULT: 'hsl(var(--destructive))', foreground: 'hsl(var(--destructive-foreground))' },
        muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' },
        accent: { DEFAULT: 'hsl(var(--accent))', foreground: 'hsl(var(--accent-foreground))' },
        card: { DEFAULT: 'hsl(var(--card))', foreground: 'hsl(var(--card-foreground))' },
        popover: { DEFAULT: 'hsl(var(--popover))', foreground: 'hsl(var(--popover-foreground))' },
      },
      // Fixed page colours, defined in globals.css for light and dark.
      textColor: { ...colorsFor('t'), ink: 'var(--ink)', mid: 'var(--ink-mid)', soft: 'var(--ink-soft)', faint: 'var(--ink-faint)', brand: 'var(--brand-text)', 'brand-deep': 'var(--brand-deep)', primary: { DEFAULT: 'hsl(var(--primary-text, var(--primary)))', foreground: 'hsl(var(--primary-foreground))' } },
      backgroundColor: { ...colorsFor('b'), white: surfaceWhite, tint: 'var(--tint)', 'tint-soft': 'var(--tint-soft)', 'tint-blue': 'var(--tint-blue)', track: 'var(--track)' },
      gradientColorStops: { ...colorsFor('b'), white: surfaceWhite },
      borderColor: { ...colorsFor('l'), line: 'var(--line)', 'line-2': 'var(--line-2)', 'line-3': 'var(--line-3)', 'line-soft': 'var(--line-soft)', 'line-field': 'var(--line-field)' },
      divideColor: { ...colorsFor('l'), line: 'var(--line)' },
      ringColor: { ...colorsFor('l'), white: surfaceWhite },
      borderRadius: { lg: 'var(--radius)', md: 'calc(var(--radius) - 2px)', sm: 'calc(var(--radius) - 4px)' },
    },
  },
  plugins: [require('tailwindcss-animate'), plugin(({ addBase }) => addBase({ ':root': light, 'html[data-theme="dark"]': night }))],
};
