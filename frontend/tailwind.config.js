/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  future: { hoverOnlyWhenSupported: true },   // no hover colour stuck after a tap
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['var(--font-ui)', 'system-ui', 'sans-serif'] },   // the chosen font: globals.css
      // Values switch by theme in globals.css.
      colors: {
        app:     'var(--app)',
        surface: 'var(--surface)',
        raised:  'var(--raised)',
        thumb:   'var(--thumb)',
        line:    'var(--line)',
        rule:    'var(--rule)',
        margin:  'var(--margin)',
        ink:     'var(--ink)',
        muted:   'var(--muted)',
        good:    'var(--good)',
        'good-soft': 'var(--good-soft)',
        bad:     'var(--bad)',
        within:  'var(--within)',
        over:    'var(--over)',
      },
    },
  },
  plugins: [],
};
