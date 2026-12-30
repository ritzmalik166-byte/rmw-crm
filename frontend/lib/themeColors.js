/**
 * Light and dark colours for Tailwind's palette classes. tailwind.config.js turns each shade into a CSS variable, so
 * `bg-white`, `text-slate-700` or `bg-amber-50` follow the theme without `dark:` classes. Light values are Tailwind's own.
 * Text, backgrounds and lines have separate variables because they move in opposite directions in the dark.
 */
const palette = require('tailwindcss/colors');

const HUES = ['slate', 'gray', 'zinc', 'neutral', 'red', 'orange', 'amber', 'yellow', 'lime', 'green', 'emerald', 'teal', 'cyan', 'sky', 'blue', 'indigo', 'violet', 'purple', 'fuchsia', 'pink', 'rose'];
const GREYS = new Set(['slate', 'gray', 'zinc', 'neutral']);
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const SURFACE = '#161e33';

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const triple = (hex) => rgb(hex).join(' ');
const mix = (a, b, t) => rgb(a).map((v, i) => Math.round(v * t + rgb(b)[i] * (1 - t))).join(' ');

const GREY = {
  t: { 300: '#5d6a88', 400: '#8391b0', 500: '#9ba8c4', 600: '#b0bbd2', 700: '#c6cfe1', 800: '#d9dfec', 900: '#e9edf6', 950: '#f3f5fa' },
  b: { 50: '#1b243c', 100: '#222d48', 200: '#28344f', 300: '#3d4b70', 700: '#3a476a', 800: '#34415f', 900: '#33405f', 950: '#0a0f1c' },
  l: { 50: '#1f2942', 100: '#232e49', 200: '#2b3757', 300: '#3b4970', 400: '#55658f' },
};
const TEXT = { 500: 400, 600: 400, 700: 300, 800: 200, 900: 100, 950: 50 };
const TINT = { b: { 50: 0.16, 100: 0.26, 200: 0.4 }, l: { 50: 0.2, 100: 0.3, 200: 0.42, 300: 0.6 } };

function dark(kind, hue, shade) {
  const own = palette[hue][shade];
  if (GREYS.has(hue)) return triple(GREY[kind][shade] || own);
  if (kind === 't') return triple(palette[hue][TEXT[shade]] || own);
  return TINT[kind][shade] ? mix(palette[hue][500], SURFACE, TINT[kind][shade]) : triple(own);
}

const light = {};
const night = {};
for (const hue of HUES) for (const s of SHADES) for (const k of ['t', 'b', 'l']) {
  const l = triple(palette[hue][s]);
  const d = dark(k, hue, s);
  if (l !== d) { light[`--${k}-${hue}-${s}`] = l; night[`--${k}-${hue}-${s}`] = d; }
}

/** Tailwind colours for one kind: t = text, b = background, l = borders, rings and dividers. */
const colorsFor = (kind) => Object.fromEntries(HUES.map((hue) => [hue, Object.fromEntries(SHADES.map((s) => {
  const v = `--${kind}-${hue}-${s}`;
  return [s, light[v] ? `rgb(var(${v}) / <alpha-value>)` : palette[hue][s]];
}))]));

/** White surfaces go dark. Faint white (under 50%) is an overlay on something already dark, so it stays white. */
const surfaceWhite = ({ opacityValue }) => (opacityValue !== undefined && Number(opacityValue) < 0.5 ? `rgb(255 255 255 / ${opacityValue})` : `rgb(var(--surface-rgb) / ${opacityValue ?? 1})`);

module.exports = { light, night, colorsFor, surfaceWhite };
