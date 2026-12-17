'use client';

import { useMemo, useState } from 'react';
import { addMonths, daysOfMonth, longDate, monthName, monthShort, monthStart, shortDate, today } from '@/lib/dates';
import { cardBalances, rupees, rupeesShort, summarize, type Line } from '@/lib/money';
import { TITLE, useTransactions } from '@/lib/notes';
import { useRows } from '@/lib/store';
import type { Transaction } from '@/lib/types';
import { useConsistency } from './Consistency';
import { Bars, Calendar, Card, MonthNav, Stat, type Cell } from './charts';
import { Totals, TransactionLine } from './MoneyPage';
import { LoanPanel } from './Loans';
import { PageFrame } from './PageFrame';

function Breakdown({ title, lines }: { title: string; lines: Line[] }) {
  const shown = lines.length > 7 ? lines.slice(0, 6) : lines;
  const rest = lines.slice(shown.length);
  if (!lines.length) return null;
  return (
    <div>
      <h2 className="text-sm text-muted">{title}</h2>
      <dl className="mt-1 space-y-1">
        {[...shown, ...(rest.length ? [{ name: `${rest.length} more`, amount: rest.reduce((s, l) => s + Math.round(l.amount * 100), 0) / 100 }] : [])].map(l => (
          <div key={l.name} className="flex justify-between gap-3">
            <dt className="min-w-0">{l.name}</dt><dd className="shrink-0 tabular-nums">{rupees(l.amount)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const byKey = (txs: Transaction[], key: (t: Transaction) => string) => {
  const out = new Map<string, Transaction[]>();
  for (const t of txs) { const k = key(t); const l = out.get(k); if (l) l.push(t); else out.set(k, [t]); }
  return out;
};

export default function MoneyAnalysis({ date }: { date: string }) {
  const all = useTransactions();
  const sources = useRows('money_sources');
  const now = today();
  const { run, marks, tracked } = useConsistency('money');
  const [month, setMonth] = useState(monthStart(date));
  const [picked, setPicked] = useState<string | null>(date);

  const months = useMemo(() => byKey(all, t => monthStart(t.date)), [all]);
  const page = useMemo(() => months.get(month) ?? [], [months, month]);
  const s = useMemo(() => summarize(page, sources), [page, sources]);
  const days = useMemo(() => {
    const by = byKey(page, t => t.date);
    return daysOfMonth(month).map(d => ({ date: d, txs: by.get(d) ?? [], ...summarize(by.get(d) ?? [], sources) }));
  }, [page, month, sources]);
  const cells = new Map<string, Cell>(days.filter(d => d.txs.length).map(d => [d.date, {
    tone: 'plain', text: d.expense ? rupeesShort(d.expense) : d.income ? `+${rupeesShort(d.income)}` : '',
    label: [d.expense && `${rupees(d.expense)} spent`, d.income && `${rupees(d.income)} received`].filter(Boolean).join(', ') || 'no spending',
  }]));
  for (const d of days) if (marks.get(d.date) === 'none') cells.set(d.date, { tone: 'plain', text: '₹0', label: 'nothing spent' });
  const recent = Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5))
    .map(m => ({ month: m, ...summarize(months.get(m) ?? [], sources) }));
  const dues = cardBalances(all, sources).filter(c => c.owed !== 0 || sources.some(x => x.id === c.id && !x.archived));
  const spentDays = days.filter(d => d.expense > 0);
  const top = spentDays.reduce<(typeof days)[number] | null>((a, d) => (!a || d.expense > a.expense ? d : a), null);
  const day = days.find(d => d.date === picked);
  const showMonth = (m: string) => { setMonth(m); setPicked(m === monthStart(now) ? now : null); };
  const first = all.length ? monthStart(all[0].date) : monthStart(now);

  return (
    <PageFrame>
      <div className="wrap space-y-3 pb-10">
        <div>
          <h1 className="text-2xl font-medium leading-snug">{TITLE.money(month)}</h1>
          <MonthNav month={month} min={first} onChange={showMonth} />
        </div>
        <Card label="Month summary">
          <Totals {...s} />
          <dl className="mt-3 grid grid-cols-3 gap-x-3 border-t border-line pt-3">
            <Stat value={String(days.filter(d => tracked.has(d.date)).length)} label="days tracked" />
            <Stat value={String(run.current)} label="days in a row now" />
            <Stat value={String(run.best)} label="longest run" />
          </dl>
          {top && (
            <p className="mt-3 text-[13px] text-muted">
              Spent on {spentDays.length} {spentDays.length === 1 ? 'day' : 'days'}. Most: {rupees(top.expense)} on {shortDate(top.date)}.
              {s.cardSpend > 0 && ` On cards: ${rupees(s.cardSpend)}.`}
            </p>
          )}
        </Card>

        <Card label="Calendar">
          <Calendar month={month} cells={cells} selected={picked} onSelect={setPicked} />
          <p className="mt-3 text-[13px] text-muted">Spending on each day. + marks days with income only.</p>
          {day && (
            <div className="mt-3 border-t border-line pt-3" aria-live="polite">
              <h3 className="font-medium">{longDate(day.date)}</h3>
              {day.txs.length
                ? <ul>{day.txs.map(t => <TransactionLine key={t.id} tx={t} sources={sources} />)}</ul>
                : <p className="mt-1 text-muted">{marks.get(day.date) === 'none' ? 'Nothing spent.' : 'No transactions.'}</p>}
            </div>
          )}
        </Card>

        {s.expense > 0 && (
          <Card label="Daily spending">
            <Bars
              title="Spent each day" format={rupeesShort} selected={picked} onSelect={k => { if (k <= now) setPicked(k); }}
              summary={`Spending each day of ${monthName(month)}, ${rupees(s.expense)} in all. The calendar lists every figure.`}
              items={days.map((d, i) => ({
                key: d.date, value: d.expense, tick: i % 5 === 0 && i < 28 ? String(i + 1) : undefined,
                detail: `${shortDate(d.date)}: ${d.expense ? rupees(d.expense) : 'nothing spent'}`,
              }))}
            />
          </Card>
        )}
        {page.length > 0 && (
          <Card label="Breakdown">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Breakdown title="Expenses by item" lines={s.expenseByItem} />
              <Breakdown title="Expenses paid from" lines={s.expenseBySource} />
              <Breakdown title="Income by source" lines={s.incomeBySource} />
              <Breakdown title="Income stored in" lines={s.incomeByPlace} />
            </div>
          </Card>
        )}
        {recent.filter(r => r.expense > 0).length > 1 && (
          <Card label="Six months">
            <Bars
              title="Spent each month" format={rupeesShort} selected={month} onSelect={m => { if (m >= first) showMonth(m); }}
              summary={recent.map(r => `${monthName(r.month)}: ${rupees(r.expense)} spent, ${rupees(r.income)} received`).join('. ')}
              items={recent.map(r => ({ key: r.month, value: r.expense, tick: monthShort(r.month), detail: `${monthShort(r.month)}: ${rupees(r.expense)} spent, ${rupees(r.income)} in` }))}
            />
          </Card>
        )}
        <LoanPanel txs={all} />
        {dues.length > 0 && (
          <Card label="Credit cards">
            <h2 className="text-sm text-muted">Credit cards, all months</h2>
            <dl className="mt-1 space-y-1">
              {dues.map(c => (
                <div key={c.id} className="flex justify-between gap-3">
                  <dt className="min-w-0">{c.name}</dt>
                  <dd className="shrink-0 tabular-nums">{c.owed < 0 ? `${rupees(-c.owed)} overpaid` : `${rupees(c.owed)} due`}</dd>
                </div>
              ))}
            </dl>
          </Card>
        )}
      </div>
    </PageFrame>
  );
}
