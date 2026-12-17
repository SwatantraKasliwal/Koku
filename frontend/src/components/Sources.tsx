'use client';

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { looksLikeNumber } from '@/lib/money';
import { getRows, insert, remove, update, useRows } from '@/lib/store';
import type { SourceKind } from '@/lib/types';
import { CardFields, type CardTerms } from './Cards';

export const KINDS: { kind: SourceKind; title: string; hint: string; add: string; ideas: string[] }[] = [
  { kind: 'income',  title: 'Income sources', hint: 'Where money comes from.', add: 'Add an income source', ideas: ['Salary', 'Freelancing', 'Business', 'Refund', 'Cashback', 'Other income'] },
  { kind: 'account', title: 'Accounts', hint: 'What you pay from and keep money in.', add: 'Add an account', ideas: ['Bank', 'Cash', 'UPI'] },
  { kind: 'card',    title: 'Credit cards', hint: 'Optional. A nickname only, never the card number. Its limit and dates keep track of the bill.', add: 'Add a credit card', ideas: [] },
];

export interface Named extends CardTerms { id: string; name: string }

/** One kind of source as an editable list. Used by the first-time setup and by Settings. */
export function SourceList({ kind, items, onAdd, onRename, onRemove, onTerms }: {
  kind: SourceKind; items: Named[];
  onAdd: (name: string) => void; onRename: (id: string, name: string) => void; onRemove: (id: string) => void;
  onTerms: (id: string, patch: Partial<CardTerms>) => void;
}) {
  const { title, hint, add, ideas } = KINDS.find(k => k.kind === kind)!;
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const taken = (n: string, except?: string) => items.some(i => i.id !== except && i.name.toLowerCase() === n.toLowerCase());
  const check = (n: string, except?: string) =>
    looksLikeNumber(n) ? 'Use a nickname such as “HDFC”, not a card or account number.'
    : taken(n, except) ? `“${n}” is already in the list.` : null;

  const tryAdd = (n: string) => {
    const clean = n.trim();
    if (!clean) return;
    const problem = check(clean);
    setError(problem);
    if (!problem) { onAdd(clean); setName(''); }
  };
  const left = ideas.filter(i => !taken(i));

  return (
    <fieldset>
      <legend className="font-medium">{title}</legend>
      <p className="text-sm text-muted">{hint}</p>
      <ul className="mt-1">
        {items.map(i => (
          <li key={i.id} className={kind === 'card' ? 'border-b border-rule pb-3' : ''}>
            <div className={`ruled min-h-[2.75rem] ${kind === 'card' ? 'border-b-0' : ''}`}>
            <input
              key={i.name} defaultValue={i.name} maxLength={60} aria-label={`Rename ${i.name}`}
              onBlur={e => {
                const next = e.target.value.trim();
                const problem = next ? check(next, i.id) : null;
                setError(problem);
                if (!next || problem) e.target.value = i.name;
                else if (next !== i.name) onRename(i.id, next);
              }}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
              className="h-11 min-w-0 flex-1 bg-transparent"
            />
            <button type="button" className="icon-btn" aria-label={`Remove ${i.name}`} onClick={() => onRemove(i.id)}><X size={17} /></button>
            </div>
            {kind === 'card' && <CardFields name={i.name} value={i} onChange={p => onTerms(i.id, p)} />}
          </li>
        ))}
      </ul>
      <div className="ruled min-h-[2.75rem]">
        <input
          value={name} onChange={e => setName(e.target.value)} placeholder={add} aria-label={add} maxLength={60} autoComplete="off"
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); tryAdd(name); } }}
          className="h-11 min-w-0 flex-1 bg-transparent"
        />
        {name.trim() && <button type="button" className="min-h-[44px] px-3 font-medium text-good" onClick={() => tryAdd(name)}>Add</button>}
      </div>
      {error && <p role="alert" className="mt-1 text-sm text-bad">{error}</p>}
      {left.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {left.map(i => (
            <button key={i} type="button" onClick={() => tryAdd(i)} className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-surface px-3 text-sm">
              <Plus size={14} aria-hidden />{i}
            </button>
          ))}
        </div>
      )}
    </fieldset>
  );
}

/** Live editing of saved sources. */
export function SourcesEditor() {
  const sources = useRows('money_sources').filter(s => !s.archived);
  const [note, setNote] = useState<string | null>(null);

  const drop = (id: string) => {
    const s = sources.find(x => x.id === id)!;
    if (s.kind === 'account' && sources.filter(x => x.kind === 'account').length === 1) {
      setNote('Keep at least one account to pay from.');
      return;
    }
    const used = getRows('transactions').some(t => t.sourceId === id || t.cardId === id || t.intoId === id);
    if (used) update('money_sources', id, { archived: true }); else remove('money_sources', id);
    setNote(used ? `${s.name} is no longer offered. Past transactions keep its name.` : null);
  };

  return (
    <div className="space-y-6">
      {KINDS.map(({ kind }) => (
        <SourceList
          key={kind} kind={kind} items={sources.filter(s => s.kind === kind)} onRemove={drop}
          onRename={(id, name) => update('money_sources', id, { name })}
          onTerms={(id, terms) => update('money_sources', id, terms)}
          onAdd={name => {
            // Adding a removed source back continues its history instead of starting a twin.
            const old = getRows('money_sources').find(s => s.archived && s.kind === kind && s.name.toLowerCase() === name.toLowerCase());
            if (old) update('money_sources', old.id, { archived: false, name });
            else insert('money_sources', { kind, name, archived: false, creditLimit: null, renewalDay: null, billingDay: null });
          }}
        />
      ))}
      {note && <p role="status" className="text-sm text-muted">{note}</p>}
    </div>
  );
}
