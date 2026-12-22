'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { firstOpenDay, monthEnd, monthName, monthStart, shortDate, today } from '@/lib/dates';
import { isLoan, isOut, loanText } from '@/lib/loans';
import { cardBalances, rupees, summarize } from '@/lib/money';
import { TITLE, useTransactions } from '@/lib/notes';
import { go } from '@/lib/route';
import { useRows } from '@/lib/store';
import type { MoneySource, Transaction } from '@/lib/types';
import { MonthNav } from './charts';
import { CardPanels } from './Cards';
import { ConsistencyCard } from './Consistency';
import { LoanPanel } from './Loans';
import { PageFrame, TrackerTitle } from './PageFrame';
import { Tour } from './Tour';
import { TransactionComposer, TransactionEditor } from './TransactionForm';
import { Count } from './ui';

/** The running month. The month before opens too while it is within the last seven days. */
export default function MoneyPage({ date }: { date: string }) {
  const all = useTransactions();
  const sources = useRows('money_sources');
  const [editing, setEditing] = useState<string | null>(null);

  const month = monthStart(date);
  const oldest = firstOpenDay();
  const page = useMemo(() => all.filter(t => monthStart(t.date) === month), [all, month]);
  /** Newest first: latest date on top, and within a day the last one added. */
  const shown = useMemo(() => [...page].reverse(), [page]);
  const summary = useMemo(() => summarize(page, sources), [page, sources]);
  const cards = useMemo(() => cardBalances(all, sources), [all, sources]);
  const edited = page.find(t => t.id === editing);

  const top = useRef<HTMLDivElement>(null);
  const count = useRef(page.length);
  useEffect(() => {
    if (page.length > count.current) top.current?.scrollIntoView({ block: 'nearest' });
    count.current = page.length;
  }, [page.length]);

  const last = monthEnd(month);
  return (
    <PageFrame>
      <TrackerTitle title={TITLE.money(month)} when={month === monthStart(today()) ? `Today, ${shortDate(today())}` : monthName(month)}
        onAnalyse={() => go({ open: 'money', analysis: true, date })} />
      <div className="wrap space-y-2 pb-4">
        {monthStart(oldest) !== monthStart(today()) && (
          <MonthNav month={month} min={monthStart(oldest)}
            onChange={m => go({ open: 'money', date: m === monthStart(today()) ? undefined : monthEnd(m) }, { replace: true })} />
        )}
        <section aria-label="Month summary" data-tour="money-summary" className="card px-3.5 py-3"><Totals {...summary} /></section>
        <ConsistencyCard tracker="money" date={date} />
        {month === monthStart(today()) && <><CardPanels /><LoanPanel txs={all} /></>}
      </div>

      <div className="paper flex-1 border-t border-rule" data-tour="money-list">
        {page.length === 0 && (
          <div className="ruled"><span className="gutter" /><p className="px-3 text-muted">No transactions this month. Add the first one below.</p></div>
        )}
        <div ref={top} className="scroll-mt-20" />
        <ul>
          {shown.map((t, i) => (
            <TransactionLine key={t.id} tx={t} sources={sources} day={t.date !== shown[i - 1]?.date ? Number(t.date.slice(8)) : ''} onOpen={() => setEditing(t.id)} />
          ))}
        </ul>
      </div>

      <TransactionComposer key={date} date={date} sources={sources} cards={cards} min={month > oldest ? month : oldest} max={last < today() ? last : today()} />
      {edited && <TransactionEditor key={edited.id} tx={edited} sources={sources} onClose={() => setEditing(null)} />}
      <Tour id="money" />
    </PageFrame>
  );
}

export function Totals({ income, expense, net }: { income: number; expense: number; net: number }) {
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
      {([['Income', income], ['Expenses', expense], ['Net balance', net]] as const).map(([label, v]) => (
        <div key={label} className="min-w-0 last:col-span-2 last:flex last:items-baseline last:justify-between sm:last:col-span-1 sm:last:block">
          <dt className="text-[13px] text-muted">{label}</dt>
          <dd className={`whitespace-nowrap text-[17px] font-medium tabular-nums sm:text-xl ${label === 'Net balance' && v < 0 ? 'text-bad' : ''}`}><Count value={v} format={rupees} /></dd>
        </div>
      ))}
    </dl>
  );
}

/** On the page: a ruled line with its day in the margin, opening the editor. In the analysis: just the line. */
export function TransactionLine({ tx, sources, day, onOpen }: { tx: Transaction; sources: MoneySource[]; day?: number | ''; onOpen?: () => void }) {
  const name = (id: string | null) => sources.find(s => s.id === id)?.name ?? 'Removed source';
  const bill = tx.type === 'card_payment';
  const loan = isLoan(tx.type) ? tx.type : null;
  const what = loan ? loanText(loan, tx.person) : bill ? 'Card bill' : tx.type === 'income' ? 'Income' : 'Expense';
  const into = sources.find(s => s.id === tx.intoId);
  const kept = !tx.intoId ? '' : into?.kind === 'card' ? `, back to ${into.name}` : ` into ${name(tx.intoId)}`;
  const line = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-snug sm:text-base">{tx.description || what}</span>
        <span className="mt-0.5 block text-xs leading-snug text-muted sm:text-[13px]">
          {loan ? `${tx.description ? `${what} · ` : ''}${isOut(loan) ? 'from' : 'into'} ${name(tx.sourceId)} · not ${isOut(loan) ? 'an expense' : 'income'}`
            : bill ? `${name(tx.sourceId)} to ${name(tx.cardId)} · already counted when spent` : `${tx.type === 'income' ? 'Income' : 'Expense'} · ${name(tx.sourceId)}${kept}`}
        </span>
      </span>
      <span className={`shrink-0 whitespace-nowrap text-[15px] tabular-nums sm:text-base ${tx.type === 'income' ? 'text-good' : bill || loan ? 'text-muted' : ''}`}>
        {bill ? '' : tx.type === 'income' || (loan && !isOut(loan)) ? '+' : '−'}{rupees(tx.amount)}
      </span>
    </>
  );
  if (!onOpen) return <li className="flex items-center gap-3 py-2">{line}</li>;
  return (
    <li className="ruled rise">
      <span className="gutter text-[13px]" title={shortDate(tx.date)}>{day}</span>
      <button onClick={onOpen} aria-label={`Edit ${tx.description || what}, ${rupees(tx.amount)}, ${shortDate(tx.date)}`}
        className="flex w-full min-w-0 items-center gap-3 px-3 py-2 text-left">{line}</button>
    </li>
  );
}
