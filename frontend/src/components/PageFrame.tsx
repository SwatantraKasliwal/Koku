'use client';

import { ArrowLeft, ChevronRight, Search, Trash2 } from 'lucide-react';
import { titleOf } from '@/lib/notes';
import { go, goBack } from '@/lib/route';
import { remove, restore, useStatus } from '@/lib/store';
import { showToast } from '@/lib/ui';
import type { Note } from '@/lib/types';

/** Quiet while all is well; says plainly when something isn't on the server yet. */
export function SyncBadge() {
  const s = useStatus();
  const waiting = s.pending + s.rejected;
  const [text, tone] =
    s.storageFailed ? ['Not saved on device', 'bad']
    : s.rejected ? [`${s.rejected} not synced`, 'bad']
    : s.state === 'offline' ? [waiting ? `Offline · ${waiting} to sync` : 'Offline', 'muted']
    : s.state === 'error' ? ['Sync delayed', 'bad']
    : waiting || s.state === 'syncing' ? ['Saving…', 'muted']
    : ['Saved', 'good'];
  return (
    <span role="status" className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-medium ${
      tone === 'good' ? 'bg-good-soft text-good' : tone === 'bad' ? 'bg-surface text-bad' : 'bg-surface text-muted'}`}>
      {text}
    </span>
  );
}

export function Credit({ className = '' }: { className?: string }) {
  return (
    <footer className={`text-[13px] text-muted ${className}`}>
      Created and maintained by{' '}
      <a href="https://avitatechnologies.com/" target="_blank" rel="noopener noreferrer"
        className="whitespace-nowrap py-2 font-medium text-good underline-offset-4 hover:underline">Avita Technologies</a>
    </footer>
  );
}

export function deleteNote(note: Note) {
  remove('notes', note.id);
  showToast(`“${titleOf(note).slice(0, 30)}” deleted`, () => restore('notes', note.id));
  goBack();
}

export function PageFrame({ note, searching, children }: { note?: Note; searching?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="glass sticky top-0 z-20 pt-[env(safe-area-inset-top)]">
        <div className="wrap flex h-14 items-center">
          <button className="icon-btn -ml-3" aria-label="Back" onClick={goBack}><ArrowLeft size={21} /></button>
          <div className="flex-1" />
          <SyncBadge />
          {!searching && <button className={`icon-btn ${note ? '' : '-mr-3'}`} aria-label="Search" onClick={() => go({ search: true })}><Search size={19} /></button>}
          {note && <button className="icon-btn -mr-3" aria-label="Delete note" onClick={() => deleteNote(note)}><Trash2 size={19} /></button>}
        </div>
      </header>
      <main className="page mx-auto flex w-full max-w-3xl flex-1 flex-col">{children}</main>
    </div>
  );
}

/** Title of a tracker, with the way into its analysis. */
export function TrackerTitle({ title, when, onAnalyse }: { title: string; when: string; onAnalyse: () => void }) {
  return (
    <div className="wrap pb-2">
      <h1 className="text-2xl font-medium leading-snug">{title}</h1>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <p className="text-[15px] text-muted">{when}</p>
        <button className="-mx-1 flex min-h-[44px] items-center gap-1 px-1 text-[15px] font-medium text-good" onClick={onAnalyse}>
          Show detailed analysis<ChevronRight size={17} aria-hidden />
        </button>
      </div>
    </div>
  );
}
