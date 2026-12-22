import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

// ─── Toast with undo ────────────────────────────────────────────────────────

export interface Toast { message: string; undo?: () => void }
let toast: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const setToast = (t: Toast | null) => { toast = t; listeners.forEach(fn => fn()); };

export function showToast(message: string, undo?: () => void) {
  clearTimeout(timer);
  setToast({ message, undo });
  timer = setTimeout(() => setToast(null), undo ? 7000 : 4000);
}
export const hideToast = () => setToast(null);
export const useToast = () => useSyncExternalStore(
  fn => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => toast, () => null,
);

// ─── Popups that can wait ───────────────────────────────────────────────────

const busy = () => !!document.querySelector('dialog[open], .menu, .splash, .tour')
  || !!document.activeElement?.matches('input:not([type=checkbox]):not([type=radio]), textarea, select');

/** Runs something once nothing is open and no field is being typed in. Returns the cancel. */
export const useWhenIdle = () => useCallback((run: () => void) => {
  const tryNow = () => { if (!busy()) { clearInterval(timer); run(); } };
  const timer = setInterval(tryNow, 1200);
  tryNow();
  return () => clearInterval(timer);
}, []);

// ─── Theme ──────────────────────────────────────────────────────────────────

export type Theme = 'system' | 'light' | 'dark';
const THEME_KEY = 'notepad_theme';
export const getTheme = (): Theme => (localStorage.getItem(THEME_KEY) as Theme | null) ?? 'system';

/** Same rule as the pre-paint script in layout.tsx. */
export function setTheme(t: Theme) {
  if (t === 'system') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, t);
  applyTheme();
}
export function applyTheme() {
  const t = getTheme();
  const dark = t === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : t === 'dark';
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#F7F7F5');
}

// ─── Installing ─────────────────────────────────────────────────────────────

interface InstallEvent extends Event { prompt(): Promise<unknown> }

/** The browser's install prompt, once it offers one. null = nothing to offer. */
export function useInstall(): (() => void) | null {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  useEffect(() => {
    const offer = (e: Event) => { e.preventDefault(); setEvent(e as InstallEvent); };
    const clear = () => setEvent(null);
    window.addEventListener('beforeinstallprompt', offer);
    window.addEventListener('appinstalled', clear);
    return () => {
      window.removeEventListener('beforeinstallprompt', offer);
      window.removeEventListener('appinstalled', clear);
    };
  }, []);
  return event && (() => { void event.prompt(); setEvent(null); });
}
