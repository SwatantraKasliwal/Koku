/**
 * Paper and font: what the notebook looks like. Kept on this device, like the light/dark choice.
 *
 * A paper sets every colour token (globals.css, [data-paper=…]); a font sets --font-ui.
 * "Shuffle" picks a paper and a font each day, never the same one as the day before.
 */

export const PAPERS = [
  { id: 'default',  name: 'Koku default',  note: 'Glass & ruled',     app: '#F7F7F5', dark: null },
  { id: 'minimal',  name: 'Minimal White', note: 'Clean & calm',       app: '#FCFCFB', dark: false },
  { id: 'old',      name: 'Old Paper',     note: 'Vintage & classic',  app: '#E6D3AE', dark: false },
  { id: 'notebook', name: 'Notebook',      note: 'Simple & familiar',  app: '#FFFFFF', dark: false },
  { id: 'dots',     name: 'Dot Grid',      note: 'Structured & minimal', app: '#FBFAF7', dark: false },
  { id: 'vintage',  name: 'Vintage Diary', note: 'Nostalgic & warm',   app: '#EEDDBD', dark: false },
  { id: 'sage',     name: 'Sage Green',    note: 'Fresh & peaceful',   app: '#E4EADA', dark: false },
  { id: 'lavender', name: 'Soft Lavender', note: 'Calm & dreamy',      app: '#EFE3EE', dark: false },
  { id: 'midnight', name: 'Midnight',      note: 'Bold & focused',     app: '#1B1A19', dark: true },
] as const;

/** The font each is drawn in is the CSS variable next/font sets up in layout.tsx. */
export const FONTS = [
  { id: 'default',    name: 'Koku default',   family: 'Poppins',          css: 'var(--font-poppins)' },
  { id: 'inter',      name: 'Modern Sans',    family: 'Inter',            css: 'var(--font-inter)' },
  { id: 'lora',       name: 'Serif',          family: 'Lora',             css: 'var(--font-lora)' },
  { id: 'playfair',   name: 'Editorial',      family: 'Playfair Display', css: 'var(--font-playfair)' },
  { id: 'courier',    name: 'Typewriter',     family: 'Courier Prime',    css: 'var(--font-courier)' },
  { id: 'caveat',     name: 'Handwritten',    family: 'Caveat',           css: 'var(--font-caveat)' },
  { id: 'dancing',    name: 'Cursive',        family: 'Dancing Script',   css: 'var(--font-dancing)' },
  { id: 'allura',     name: 'Calligraphy',    family: 'Allura',           css: 'var(--font-allura)' },
  { id: 'merri',      name: 'Newspaper',      family: 'Merriweather',     css: 'var(--font-merri)' },
  { id: 'jetbrains',  name: 'Developer',      family: 'JetBrains Mono',   css: 'var(--font-jetbrains)' },
  { id: 'kalam',      name: 'Playful',        family: 'Kalam',            css: 'var(--font-kalam)' },
  { id: 'manrope',    name: 'Minimal Elegant', family: 'Manrope',         css: 'var(--font-manrope)' },
] as const;

export type PaperId = typeof PAPERS[number]['id'];
export type FontId = typeof FONTS[number]['id'];
export type Mode = 'system' | 'light' | 'dark';

export interface Appearance {
  mode: Mode;            // light or dark: only the default paper follows it
  paper: PaperId;
  font: FontId;
  shuffle: boolean;
}

/** Today's shuffle, and the one before it so the next day can differ from it. */
export interface Shuffled { day: string; paper: PaperId; font: FontId }

export const KEYS = { mode: 'notepad_theme', paper: 'koku_paper', font: 'koku_font', shuffle: 'koku_shuffle', today: 'koku_shuffle_day' } as const;

/**
 * Decides and applies the look. Self-contained on purpose: layout.tsx runs this very function's
 * source before first paint, so it may use nothing from outside its own body and arguments.
 * Returns what is shown.
 */
export function paint(papers: { id: string; app: string; dark: boolean | null }[], fonts: string[], keys: typeof KEYS) {
  const ls = localStorage;
  const d = new Date();
  const day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const ids = papers.map(p => p.id);
  const known = (list: string[], v: string | null) => (v && list.includes(v) ? v : 'default');
  // Any one of the list but the one before; Math.random is plenty for a look.
  const other = (list: string[], not: string | null) => {
    const pool = list.filter(x => x !== not);
    return pool[Math.floor(Math.random() * pool.length)];
  };

  let paper = known(ids, ls.getItem(keys.paper));
  let font = known(fonts, ls.getItem(keys.font));
  if (ls.getItem(keys.shuffle) === '1') {
    let today: { day?: string; paper?: string; font?: string } = {};
    try {
      const saved = JSON.parse(ls.getItem(keys.today) || '{}');
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) today = saved;
    } catch { /* start over */ }
    if (today.day !== day || !today.paper || !ids.includes(today.paper) || !today.font || !fonts.includes(today.font)) {
      // The day before is whatever was showing last, shuffled or chosen.
      today = { day, paper: other(ids, today.paper ?? paper), font: other(fonts, today.font ?? font) };
      ls.setItem(keys.today, JSON.stringify(today));
    }
    paper = today.paper!;
    font = today.font!;
  }

  const p = papers.find(x => x.id === paper)!;
  const mode = ls.getItem(keys.mode);
  const dark = p.dark ?? (mode ? mode === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
  root.dataset.paper = paper;
  root.dataset.font = font;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', p.dark === null ? (dark ? '#000000' : '#F7F7F5') : p.app);
  return { paper, font, dark };
}

const PAINT_ARGS = () => [PAPERS.map(p => ({ id: p.id, app: p.app, dark: p.dark })), FONTS.map(f => f.id), KEYS] as const;

/** The script layout.tsx puts in the page, so the right paper is there before anything is drawn. */
export const PREPAINT = `(function(){try{(${paint.toString()}).apply(null,${JSON.stringify(PAINT_ARGS())})}catch(e){}})()`;

// ─── For the app ────────────────────────────────────────────────────────────

const listeners = new Set<() => void>();
let shown: { paper: PaperId; font: FontId; dark: boolean } | null = null;

/** Paints again: after a change, when the device goes light or dark, or when a new day starts. */
export function applyAppearance() {
  const now = paint(...PAINT_ARGS()) as NonNullable<typeof shown>;
  if (shown && shown.paper === now.paper && shown.font === now.font && shown.dark === now.dark) return;
  shown = now;   // a new object only when it changed: React compares it
  listeners.forEach(fn => fn());
}

export function getAppearance(): Appearance {
  const mode = localStorage.getItem(KEYS.mode);
  const paper = localStorage.getItem(KEYS.paper);
  const font = localStorage.getItem(KEYS.font);
  return {
    mode: mode === 'light' || mode === 'dark' ? mode : 'system',
    paper: PAPERS.some(p => p.id === paper) ? paper as PaperId : 'default',
    font: FONTS.some(f => f.id === font) ? font as FontId : 'default',
    shuffle: localStorage.getItem(KEYS.shuffle) === '1',
  };
}

/** What is on screen now: today's shuffle, or the chosen ones. */
export function shownLook() {
  if (!shown) applyAppearance();
  return shown!;
}

export function subscribeLook(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function setMode(mode: Mode) {
  if (mode === 'system') localStorage.removeItem(KEYS.mode); else localStorage.setItem(KEYS.mode, mode);
  applyAppearance();
}

/** Choosing a paper or a font by hand ends the shuffle; the other one stays as it is today. */
function choose(key: 'paper' | 'font', id: string) {
  if (localStorage.getItem(KEYS.shuffle) === '1') {
    const now = shownLook();
    localStorage.setItem(KEYS.paper, now.paper);
    localStorage.setItem(KEYS.font, now.font);
    localStorage.removeItem(KEYS.shuffle);
  }
  localStorage.setItem(KEYS[key], id);
  applyAppearance();
}
export const setPaper = (id: PaperId) => choose('paper', id);
export const setFont = (id: FontId) => choose('font', id);

export function setShuffle(on: boolean) {
  if (on) {
    // Starts today with a fresh pick, different from what is showing.
    const now = shownLook();
    localStorage.setItem(KEYS.today, JSON.stringify({ day: '', paper: now.paper, font: now.font }));
    localStorage.setItem(KEYS.shuffle, '1');
  } else {
    // Keeps today's look as the chosen one.
    const now = shownLook();
    localStorage.setItem(KEYS.paper, now.paper);
    localStorage.setItem(KEYS.font, now.font);
    localStorage.removeItem(KEYS.shuffle);
    localStorage.removeItem(KEYS.today);
  }
  applyAppearance();
}
