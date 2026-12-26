'use client';

import { useLayoutEffect, useRef } from 'react';
import { today } from '@/lib/dates';
import { insert, update } from '@/lib/store';
import type { Note } from '@/lib/types';
import { LineDates, NoteLinks, NoteLoans, useLineDates } from './Loans';
import { PageFrame } from './PageFrame';
import { Tour } from './Tour';
import { GrowingText } from './ui';

/** `note` is undefined until the first keystroke of a new note. */
export default function NormalNote({ id, note }: { id: string; note?: Note }) {
  const body = useRef<HTMLTextAreaElement>(null);
  const title = useRef<HTMLTextAreaElement>(null);

  const write = (patch: Partial<Pick<Note, 'title' | 'content'>>) => {
    if (note) update('notes', id, patch);
    else insert('notes', { type: 'normal', title: '', content: '', date: today(), targets: null, ...patch }, id);
  };

  const dates = useLineDates(note);
  // Room on the right for the dates, so no line ever runs under one.
  const lines = `writing-lines pb-24 pl-[calc(var(--gutter)+0.75rem)] text-[16px] sm:pl-[calc(var(--gutter)+1rem)] sm:text-[17px] ${dates.size ? 'pr-[4.5rem]' : 'pr-3'}`;

  useLayoutEffect(() => {
    if (!note) title.current?.focus();
    // Only when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <PageFrame note={note}>
      <div className="paper flex flex-1 flex-col">
        <div className="ruled" data-tour="note-title" style={{ paddingLeft: 'var(--gutter)' }}>
          <GrowingText
            ref={title}
            singleLine
            onEnter={() => body.current?.focus()}
            value={note?.title ?? ''}
            placeholder="Title"
            aria-label="Title"
            maxLength={300}
            enterKeyHint="next"
            onChange={e => write({ title: e.target.value })}
            className="w-full px-3 py-3 font-medium leading-snug sm:px-4"
            style={{ fontSize: '1.375rem' }}
          />
        </div>
        {note && <NoteLinks note={note} />}
        <div className="relative flex shrink-0 grow flex-col">
          <GrowingText
            ref={body}
            value={note?.content ?? ''}
            data-tour="note-body"
            placeholder="Start writing"
            aria-label="Note"
            maxLength={200_000}
            onChange={e => write({ content: e.target.value })}
            className={`w-full shrink-0 grow basis-auto ${lines}`}
            style={{ minHeight: '70dvh' }}
          />
          <LineDates text={note?.content ?? ''} dates={dates} className={lines} />
        </div>
      </div>
      {note && <NoteLoans note={note} />}
      <Tour id="notes" />
    </PageFrame>
  );
}
