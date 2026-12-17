'use client';

import { useState } from 'react';
import { insert } from '@/lib/store';
import { KINDS, SourceList, type Named } from './Sources';
import type { SourceKind } from '@/lib/types';

const named = (name: string): Named => ({ id: crypto.randomUUID(), name, creditLimit: null, renewalDay: null, billingDay: null });

/** Asked once, before the first money page. Nothing is saved until the end. */
export default function MoneySetup() {
  const [draft, setDraft] = useState<Record<SourceKind, Named[]>>(() => ({
    income: [named('Salary')], account: [named('Bank'), named('Cash')], card: [],
  }));
  const [error, setError] = useState(false);
  const change = (kind: SourceKind, fn: (list: Named[]) => Named[]) => {
    setError(false);
    setDraft(d => ({ ...d, [kind]: fn(d[kind]) }));
  };

  return (
    <form
      className="space-y-7"
      onSubmit={e => {
        e.preventDefault();
        if (!draft.account.length) { setError(true); return; }
        // Accounts last: having one is what marks the setup as done.
        for (const kind of ['income', 'card', 'account'] as const) {
          for (const s of draft[kind]) insert('money_sources', { kind, name: s.name, archived: false, creditLimit: s.creditLimit, renewalDay: s.renewalDay, billingDay: s.billingDay }, s.id);
        }
      }}
    >
      <div>
        <h1 className="text-2xl font-medium">Where your money moves</h1>
        <p className="mt-1 text-muted">Rename, add or remove anything here, now or later in Settings.</p>
      </div>
      {KINDS.map(({ kind }) => (
        <SourceList
          key={kind} kind={kind} items={draft[kind]}
          onAdd={name => change(kind, l => [...l, named(name)])}
          onRename={(id, name) => change(kind, l => l.map(s => (s.id === id ? { ...s, name } : s)))}
          onTerms={(id, terms) => change(kind, l => l.map(s => (s.id === id ? { ...s, ...terms } : s)))}
          onRemove={id => change(kind, l => l.filter(s => s.id !== id))}
        />
      ))}
      {error && <p role="alert" className="text-sm text-bad">Add at least one account to pay from, such as Bank or Cash.</p>}
      <button className="btn-main w-full">Save and open the page</button>
    </form>
  );
}
