import { fold, PHRASES, type Phrase } from './loanWords.ts';
import type { LoanKind, Note, Transaction } from './types.ts';

// Reading "lent 500 to Rahul" out of a note, and what people owe each other.

export interface LoanLine {
  kind: LoanKind;
  /** In rupees. null when the line names another currency: that has to be asked. */
  amount: number | null;
  foreign?: string;
  person: string;
}

export const LOAN_KINDS: LoanKind[] = ['lent', 'borrowed', 'got_back', 'paid_back'];
export const isLoan = (type: string): type is LoanKind => (LOAN_KINDS as string[]).includes(type);
/** Money that left the account, as against money that came in. */
export const isOut = (kind: LoanKind) => kind === 'lent' || kind === 'paid_back';
export const LOAN_LABEL: Record<LoanKind, string> = { lent: 'Lent', borrowed: 'Borrowed', got_back: 'Got back', paid_back: 'Paid back' };

/** "Lent to Rahul", "Borrowed from Priya". */
export const loanText = (kind: LoanKind, person?: string | null) =>
  `${LOAN_LABEL[kind]}${person ? ` ${isOut(kind) ? 'to' : 'from'} ${person}` : ''}`;

// ─── The amount ─────────────────────────────────────────────────────────────

const HOME = String.raw`₹|rs\.?|inr|rupees?|rupaye|rupay|rupaiya|rupiya|रुपये|रूपये|रुपए|रुपया|रु\.?|টাকা|taka|ரூபாய்|రూపాయలు|રૂપિયા|روپے`;
const OTHER = String.raw`us\$|a\$|c\$|s\$|hk\$|r\$|[$€£¥₩₽₺฿₫₱₦₪₴₵]|usd|eur|gbp|aed|sar|qar|jpy|cny|krw|rub|idr|myr|sgd|cad|aud|chf|brl|mxn|zar|ngn|kes|php|vnd|thb|bdt|pkr|lkr|npr|dollars?|euros?|pounds?|yen|yuan|dirhams?|riyals?|dinars?|pesos?|reais|francs?|roubles?|rubles?|lira|baht|ringgit|rupiah|shillings?|naira|rand|dolares|元|块|塊|円|원`;
const TIMES: Record<string, number> = {
  k: 1e3, thousand: 1e3, hazar: 1e3, hazaar: 1e3, 'हजार': 1e3, 'हज़ार': 1e3, l: 1e5, lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5, 'लाख': 1e5,
  cr: 1e7, crore: 1e7, crores: 1e7, 'करोड़': 1e7, 'करोड': 1e7, m: 1e6, mn: 1e6, million: 1e6, sau: 100, hundred: 100, 'सौ': 100, '万': 1e4, '만': 1e4, '千': 1e3,
};
const times = Object.keys(TIMES).map(k => fold(k)).sort((a, b) => b.length - a.length).join('|');
const FACTOR = new Map(Object.entries(TIMES).map(([k, v]) => [fold(k), v]));
const word = (list: string) => `(?:${list})(?![\\p{L}\\p{M}])`;
const AMOUNT = new RegExp(
  `(?<![a-z\\d.,/]|\\d[:-]|[a-z]-)(?:(?<h1>${fold(HOME)})|(?<o1>${OTHER}))?\\s*(?<n>\\d[\\d,]*(?:\\.\\d+)?)(?:\\s*(?<t>${times})(?![\\p{L}\\p{M}]))?(?:\\s*(?:/-|(?<h2>${word(fold(HOME))})|(?<o2>${OTHER})(?![a-z])))?`, 'gu');
/** A number that is a date, a time, a share or a place in a row. */
const NOT_MONEY = /^\s*(%|:\d|\/\d|-\d|(?:st|nd|rd|th|am|pm|days?|weeks?|months?|years?|din|mahine|hours?|hrs?|mins?|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(?![a-z]{4,}))/;

interface Amount { value: number; foreign?: string; at: number; end: number }

function amountIn(s: string): Amount | null {
  let best: (Amount & { sure: number }) | null = null;
  for (const m of s.matchAll(AMOUNT)) {
    const g = m.groups!;
    const value = Number(g.n.replaceAll(',', '')) * (g.t ? FACTOR.get(g.t)! : 1);
    const end = m.index + m[0].length;
    const rest = s.slice(end);
    const foreign = g.o1 || g.o2;
    const marked = !!(g.h1 || g.h2 || foreign || m[0].endsWith('/-'));
    if (!(value > 0 && value <= 999_999_999_999)) continue;
    if (!marked && (NOT_MONEY.test(rest) || g.n.replaceAll(',', '').length > 9)) continue;
    // "Borrowed 3 books": a small bare number counts the thing after it.
    const next = rest.match(/^\s+([\p{L}\p{M}]+)/u)?.[1];
    if (!marked && !g.t && value < 100 && next && !SMALL.has(next)) continue;
    const sure = marked ? 2 : g.t ? 1 : 0;
    if (!best || sure > best.sure) best = { value: Math.round(value * 100) / 100, foreign: foreign ? m[0].trim() : undefined, at: m.index, end, sure };
  }
  return best;
}

// ─── The person ─────────────────────────────────────────────────────────────

const set = (s: string) => new Set(s.split(/\s+/).map(fold));
/** Never a name. */
const SMALL = set(`to from with by for on at in of as and or the a an my our his her their me i we us it is was be been have has had will would just also again already then still only
  today yesterday tomorrow tonight morning evening monday tuesday wednesday thursday friday saturday sunday last next this that week month year
  jan feb mar apr may jun jul aug sep oct nov dec january february march april june july august september october november december
  back loan loans cash money amount advance online upi gpay paytm phonepe bank account acc transfer rupees rs total full half some more due dues debt lunch dinner via through using
  ko se ne ka ki ke ka hai hain tha the thi ye woh maine main mujhe mujhse mujse mere mera meri aaj kal udhar udhaar udhari karz karza karja paise paisa rupaye aur wapas wapis vapas
  को से ने का की के है हैं था थे मैंने मुझे मुझसे मेरे मेरा आज कल उधार कर्ज पैसे रुपये और वापस ला ni mala
  el la los las un una de del al a para por le me yo he lo do da dos das o os as ao eu um uma
  du des au aux je j'ai ai ont est une et il elle lui leur ich habe hat ist dem den der die das von an fur mir mich ein eine einen zuruck
  ho ha mi gli le il di ik heb aan van het een av af til fra jeg jag ke kepada dari saya aku sudah uang ng si ni kay sa ako ko`);
/** Before a name … */
const BEFORE = set('to from with by aan van an von para al del do da ao kepada dari ke od av af fra til fran kay si ni');
/** … and after one. */
const AFTER = set('ko se ne को से ने ला ను కి కు');
const PUNCTUATION = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}]+$/gu;

const tidy = (name: string) => (/^[a-z]/.test(name) && name === name.toLowerCase()
  ? name.replace(/(^|\s)\p{Ll}/gu, c => c.toUpperCase()) : name).slice(0, 60);

function personIn(line: string, phrase: Phrase | null): string {
  // Scripts without spaces: the name leans on a particle.
  const cjk = line.match(/(?:借给|借給|还给|還給|欠|向|跟)([\p{Script=Han}A-Za-z]{1,12}?)(?=借|还|還|了|\s|\d|$)/u)
    ?? line.match(/([\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}A-Za-z]{1,12}?)(?:さん|くん|君|ちゃん)?(?:に|から|へ)/u)
    ?? line.match(/([\p{Script=Hangul}A-Za-z]{1,10}?)(?:에게서|에게|한테서|한테)/u);
  if (cjk && cjk[1] !== '我') return tidy(cjk[1]);

  const keyword = new Set((phrase?.parts ?? []).flatMap(p => p.split(' ')));
  // `stop`: a name cannot run past it. `skip`: not a name, but says nothing about where one ends.
  const tokens = line.split(/\s+/).map(raw => {
    const text = raw.replace(PUNCTUATION, '').replace(/['’]s$/u, '');
    const f = fold(text);
    return { text, f, ends: /[,.;:)!?]$/.test(raw), name: !!f && !SMALL.has(f) && !keyword.has(f) && !/\d/.test(f) && !CURRENCY.test(f) };
  });
  const run = (i: number) => {
    const out: string[] = [];
    while (tokens[i] && ['my', 'our', 'the', 'mr', 'mrs', 'ms'].includes(tokens[i].f)) i++;
    for (; tokens[i]?.name && out.length < 2; i++) { out.push(tokens[i].text); if (tokens[i].ends) break; }
    return out.join(' ');
  };
  for (let i = 0; i < tokens.length; i++) if (BEFORE.has(tokens[i].f)) { const name = run(i + 1); if (name) return tidy(name); }
  for (let i = 1; i < tokens.length; i++) {
    if (AFTER.has(tokens[i].f) && tokens[i - 1].name) return tidy([tokens[i - 2]?.name ? tokens[i - 2].text : '', tokens[i - 1].text].join(' ').trim());
  }
  // "Lent Rahul 500", "Rahul 500": the first words that can be a name, a capital letter first.
  const named = tokens.findIndex(t => t.name && /^\p{Lu}/u.test(t.text));
  return tidy(run(named >= 0 ? named : tokens.findIndex(t => t.name)));
}
const CURRENCY = new RegExp(`^(?:${fold(HOME)}|${OTHER}|${times})$`, 'u');

// ─── Whole lines ────────────────────────────────────────────────────────────

const NEGATED = /(?<!\p{L})(?:not|never|didn't|didnt|don't|dont|won't|wont|nahi|nahin|nhi|नहीं)(?!\p{L})/u;
/** "Rahul borrowed 500": someone else did it, so it is the other way round for the writer. */
const MIRROR: Record<LoanKind, LoanKind> = { lent: 'borrowed', borrowed: 'lent', got_back: 'paid_back', paid_back: 'got_back' };
const BY_SUBJECT = set('lent loaned lended borrowed borowed repaid returned gave took sent transferred');
const SELF = set('i we ive');

/** Spending and income, which the everyday words are used for just as often. */
const NOT_A_LOAN = /(?<!\p{L})(?:salary|wages?|bills?|rent|emi|fees?|tax|gst|electricity|recharge|refunds?|cashback|interest|premium|insurance|subscription|grocer(?:y|ies)|vegetables?|milk|petrol|diesel|fuel|tickets?|fare|tip|donation|shop|store|market|mall|restaurant|hotel|cafe|office|company|school|college|hospital|clinic|doctor|landlord|maid|atm|wallet|savings?|fd|sip|amazon|flipkart|myntra|swiggy|zomato|blinkit|zepto|netflix|spotify|uber|ola|rapido|airtel|jio)(?!\p{L})/u;

/** "Sent 500 to Rahul", "Paid Rahul 500", "Rahul took 500": is a person named where one belongs? */
function weakFits(line: string, s: string, phrase: Phrase): boolean {
  if (NOT_A_LOAN.test(s)) return false;
  const last = phrase.parts.at(-1)!;
  if (/(^| )me$/.test(last)) return personIn(line, phrase) !== '';
  const words = line.split(/\s+/).map(w => w.replace(PUNCTUATION, ''));
  const name = (w?: string) => !!w && /^\p{Lu}/u.test(w) && !SMALL.has(fold(w)) && !SELF.has(fold(w));
  const plain = (w?: string) => !!w && /^\p{L}/u.test(w) && !SMALL.has(fold(w)) && !CURRENCY.test(fold(w));
  const end = last.split(' ').at(-1)!;
  const at = words.findIndex(w => fold(w) === end);
  // After "to" or "from" any word that can be a name will do; without one it takes a capital letter.
  // "Paid for lunch" names nobody, so "for" takes a capital letter too.
  const fits = end === 'for' ? name : plain;
  if (/^(to|from|for)$/.test(end)) return words.some((w, i) => fold(w) === end && fits(words[/^(my|our|the)$/i.test(words[i + 1] ?? '') ? i + 2 : i + 1]));
  return name(words[at + 1]) || (at > 0 && at <= 2 && words.slice(0, at).every(name));
}

function phraseIn(s: string, line?: string): { phrase: Phrase; at: number } | null {
  for (const phrase of PHRASES) {           // longest first
    const m = phrase.find.exec(s);
    if (m && (!phrase.weak || (line !== undefined && weakFits(line, s, phrase)))) return { phrase, at: m.index };
  }
  return null;
}

function kindOf(s: string, hit: { phrase: Phrase; at: number }): LoanKind {
  const { kind, parts } = hit.phrase;
  const before = s.slice(0, hit.at).trim();
  if (/(^| )me( |$)/.test(parts.join(' '))) return kind;      // "lent me", "from me": already said
  const theyDid = BY_SUBJECT.has(parts[0].split(' ')[0]) || (kind === 'paid_back' && parts[0].startsWith('paid'));
  const who = before.split(/\s+/);
  if (theyDid && before && who.length <= 2 && !/[,.;:]/.test(before) && who.every(w => !SMALL.has(w) && !SELF.has(w) && /^\p{L}/u.test(w))
    && !/\s(?:to|from)\s+(?!me\b)\p{L}/u.test(s.slice(hit.at))) return MIRROR[kind];
  return kind;
}

// Every key press reads the whole note again, and all but one line is as it was.
const known = new Map<string, LoanLine | null>();

/** What one line says was lent, borrowed or returned. null for every other line. */
export function readLoan(line: string, inherited?: LoanKind): LoanLine | null {
  const key = `${inherited ?? ''}|${line}`;
  let loan = known.get(key);
  if (loan === undefined) {
    if (known.size > 5000) known.clear();
    known.set(key, loan = read(line, inherited));
  }
  return loan;
}

/** "3. ", "3) ", "(3) ", "[ ] ", "- ": a place in a list, never the amount. Kept when it is the only number. */
const MARKER = /^\s*(?:[-–—*•▪◦]\s*)?(?:\[[ xX✓]?\]\s*)?(?:#?\p{Nd}{1,3}\.(?!\p{Nd})|\(?\p{Nd}{1,3}\)|#\p{Nd}{1,3}\s)\s*/u;
const unlisted = (line: string) => { const rest = line.replace(MARKER, ''); return /\p{Nd}/u.test(rest) ? rest : line; };

function read(written: string, inherited?: LoanKind): LoanLine | null {
  // "Rahul:500" is two words.
  const line = unlisted(written).replace(/(\p{L}[:=])(?=[₹\p{Nd}])/gu, '$1 ');
  const s = fold(line);
  if (!/\d/.test(s)) return null;
  const hit = phraseIn(s, line);
  if ((!hit && !inherited) || NEGATED.test(s)) return null;
  const amount = amountIn(s);
  if (!amount) return null;
  return {
    kind: hit ? kindOf(s, hit) : inherited!,
    amount: amount.foreign ? null : amount.value,
    ...(amount.foreign && { foreign: amount.foreign }),
    person: personIn(line, hit?.phrase ?? null),
  };
}

/**
 * Every loan in a note, in order. A line that is only the word, such as "Lent:", makes
 * the lines under it loans of that kind, up to the next empty line.
 */
export const readLoans = (text: string): LoanLine[] => loansByLine(text).map(l => l.loan);

/** The same, each with the number of its line. */
export function loansByLine(text: string): { line: number; loan: LoanLine }[] {
  const out: { line: number; loan: LoanLine }[] = [];
  let under: LoanKind | undefined;
  for (const [n, raw] of text.split('\n').entries()) {
    const line = raw.trim().slice(0, 400);
    if (!line) { under = undefined; continue; }
    if (!/\p{Nd}/u.test(line)) {
      const s = fold(line);
      const hit = line.length <= 40 && s.split(/\s+/).length <= 4 ? phraseIn(s) : null;
      under = hit?.phrase.kind;
      continue;
    }
    const loan = readLoan(line, under);
    if (loan) out.push({ line: n, loan });
  }
  return out;
}

// ─── A note and the transactions made from it ───────────────────────────────

const same = (a?: string | null, b?: string | null) => fold(a ?? '').trim() === fold(b ?? '').trim();

export interface Open { loan: LoanLine; /** Already in Money, but the line has since been rewritten. */ was?: Transaction }

/** The transaction each loan was recorded as, where it still says the same; and the transactions left over. */
export function matchLoans(loans: LoanLine[], linked: Transaction[]): { made: (Transaction | undefined)[]; left: Transaction[] } {
  const left = [...linked].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  const made = loans.map(l => {
    const i = left.findIndex(t => t.type === l.kind && (l.amount === null || t.amount === l.amount) && same(t.person, l.person));
    return i < 0 ? undefined : left.splice(i, 1)[0];
  });
  return { made, left };
}

/** The day each line of a note's text was put in Money, by line number. */
export function lineDates(note: Pick<Note, 'title' | 'content'>, linked: Transaction[]): Map<number, string> {
  const lines = loansByLine(loanSource(note));
  const { made } = matchLoans(lines.map(l => l.loan), linked);
  // loanSource puts the title and an empty line first.
  const before = note.title.split('\n').length + 1;
  return new Map(lines.flatMap(({ line }, i) => (made[i] && line >= before ? [[line - before, made[i].date] as const] : [])));
}

/** The note's loans that are not in Money yet, or no longer say the same there. */
export function openLoans(loans: LoanLine[], linked: Transaction[]): Open[] {
  const { made, left } = matchLoans(loans, linked);
  const take = (fits: (t: Transaction) => boolean) => { const i = left.findIndex(fits); return i < 0 ? undefined : left.splice(i, 1)[0]; };
  const rest = loans.filter((_, i) => !made[i]);
  return rest.map(loan => ({
    loan,
    was: take(t => t.type === loan.kind && same(t.person, loan.person)) ?? take(t => t.amount === loan.amount && (t.type === loan.kind || same(t.person, loan.person))),
  }));
}

export const loanKey = (l: LoanLine) => `${l.kind}|${l.foreign ?? l.amount}|${fold(l.person)}`;

/** All that is written in a note, its title included. */
export const loanSource = (n: Pick<Note, 'title' | 'content'>) => `${n.title}\n\n${n.content}`;

// ─── Who owes whom ──────────────────────────────────────────────────────────

export interface Balance { person: string; /** Above zero: they owe. Below: it is owed to them. */ amount: number; last: string }

export interface NotePerson extends Balance { /** Entries this note made. */ count: number }

/**
 * Everyone a note recorded a loan with, and where things stand with them now. The figure
 * is Money's own, so note and Money always agree; 0 once settled.
 */
export function notePeople(linked: Transaction[], all: Transaction[]): NotePerson[] {
  const standing = new Map(balances(all).map(b => [fold(b.person).trim(), b]));
  const out = new Map<string, NotePerson>();
  for (const t of linked) {
    if (!isLoan(t.type)) continue;
    const person = t.person?.trim() || 'Someone';
    const key = fold(person);
    const p = out.get(key) ?? { person, amount: standing.get(key)?.amount ?? 0, last: t.date, count: 0 };
    p.count++;
    if (t.date > p.last) p.last = t.date;
    out.set(key, p);
  }
  return [...out.values()].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
}

export function balances(txs: Transaction[]): Balance[] {
  const by = new Map<string, { person: string; paise: number; last: string }>();
  for (const t of txs) {
    if (!isLoan(t.type)) continue;
    const key = fold(t.person ?? '').trim();
    const b = by.get(key) ?? { person: t.person?.trim() || 'Someone', paise: 0, last: t.date };
    b.paise += (isOut(t.type) ? 1 : -1) * Math.round(t.amount * 100);
    if (t.date > b.last) b.last = t.date;
    by.set(key, b);
  }
  return [...by.values()].filter(b => b.paise !== 0)
    .map(b => ({ person: b.person, amount: b.paise / 100, last: b.last }))
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
}
