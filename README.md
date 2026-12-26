# Koku

Notes, food and money in one place. *Koku* (石): in old Japan, the rice one person eats in a year, and the measure of wealth. An installable web app (PWA) that
works offline and syncs when the connection returns. Sign-in is with Google.

## Run it

```sh
cp .env.example .env      # fill in from Thali's backend/.env (same names)
docker compose up --build
```

Open <http://localhost:8091>.

**Google sign-in:** the address must be listed in Google Cloud Console → APIs & Services
→ Credentials → the OAuth client → *Authorized JavaScript origins*. Add
`http://localhost:8091`, and the real address once deployed. Without it the button shows
but Google refuses to sign in.

**Another address:** set `NOTEPAD_URL=https://notes.example.com` in `.env`. The API only
accepts requests from that origin. With `https`, session cookies become Secure.
Installing the app and offline use need `https` or `localhost`.

### Without Docker

```sh
cd backend  && npm install && npx prisma generate && npm run db:migrate && npm run dev   # :5050
cd frontend && npm install && npm run dev                                                # :3000
```

The service worker runs only in production builds.

## How it fits together

```
browser  memory ⇄ IndexedDB ─seal─/api/vault/sync──▶ Next.js ──proxy──▶ Express ──▶ Postgres (ciphertext)
```

- `frontend/`: Next.js, React, Tailwind. All screens are one document at `/`.
- `backend/`: Express, Prisma, zod. Sign-in, sessions, CSRF, rate limits and food search
  are carried over from Thali.

**Sync.** Edits are written to IndexedDB immediately, marked dirty, sealed and sent in the
background (`frontend/src/lib/store.ts`). The server keeps the latest edit of each row and
returns everything changed since the client's cursor (`backend/src/vault/vault.service.ts`).
To add a synced field: `frontend/src/lib/types.ts` only; a new table also goes in `TABLE_NAMES`
and `backend/src/sync/tables.ts` (whose list the vault accepts). No migration: the server stores
sealed rows of any shape.

**Encryption.** End to end, so the server and anyone with database access hold only
ciphertext (`frontend/src/lib/crypto.ts`):

- Each account has one random AES-256-GCM data key. It never leaves a device unwrapped. The
  server keeps it twice wrapped (`notepad.vault_keys`): by the passphrase (PBKDF2-SHA-256,
  600 000 rounds) and by a 160-bit recovery key shown once at setup.
- A row is JSON, deflated when large, sealed with a fresh IV and bound to its table and id
  (AES-GCM associated data). The server sees table, id, `updated_at`, `deleted_at`, size.
- Each device asks for the passphrase once and keeps the key in IndexedDB as a
  non-extractable `CryptoKey`. Signing out deletes it. Lose both passphrase and recovery key
  and the data is gone: there is no reset.
- Changing the passphrase or recovery key rewraps the same data key; nothing is re-encrypted.
- Rows from before 2.0 sit in the plain tables until the owner's device pulls them
  (`/api/vault/legacy`), seals and pushes them, then asks for the plain copy to be erased. The
  server erases only once every plain row has its sealed copy (`backend/src/vault/legacy.ts`).
- The old `/api/sync` answers 410, so a stale app can't write plain rows again.
- Not hidden: account email and name (needed for sign-in), food searches sent to the
  nutrition lookup (Koku's server, and USDA and Open Food Facts from the browser, without cookies), and what a device shows once unlocked.

**Reminders.** Web Push, as in Thali (`backend/src/notify/`). Each device subscribes with its
own time zone; every 5 minutes the server sends a bare "it's time" to devices whose clock has
passed 22:30 and that haven't had tonight's (claimed in `last_sent_on`, so never twice; a late
run still sends until midnight). The server can't read the notebook, so the device writes the
message: the app keeps tonight's text ready in IndexedDB (`frontend/src/lib/tonight.ts`) and
the service worker shows it (`frontend/public/sw.js`). A notification is always shown, since
browsers stop delivering silent pushes. Needs `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`.

**Daily email.** At 22:30 on each user's clock (time zone from the `X-Time-Zone` header the app
sends; `Asia/Kolkata` until known), once a day, claimed in `notepad.activity.email_sent_on`. The
server can't read the notebook, so it goes by what it can see: whether `food_entries` or
`habit_logs` rows were written that day. It goes every night to anyone who uses Koku: what is
missing, or a well done, plus the thought of the day (`backend/src/notify/quotes.ts`: 60 lines
picked by date, a full lap before any repeats; the notification gets a different one). The email
links to `/?open=calorie` and `/?rhythm=week`, carries a one-click unsubscribe (signed link,
`/api/email/unsubscribe`), and can be turned off in Settings (`/api/email/prefs`). Gmail allows
about 500 emails a day per account.

Render's free servers can't reach a mail server (ports 25, 465 and 587 are closed), so there the
backend hands each email over https to the web app (`frontend/src/app/mail/route.ts`), which sends
it. That is automatic on Render (`APP_URL/mail`; `MAIL_RELAY_URL` changes it, `off` disables it).
The web app then needs `SMTP_USER`, `SMTP_PASS` and the same `CRON_SECRET` as the backend (and
`EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT` if they aren't the defaults). An email that can't be sent is
tried again on the next run, until midnight; after two failures in a row the rest wait too.

**Unused accounts.** Every authenticated request marks the user active (`notepad.activity`,
at most every 10 minutes). After 30 days without, a warning goes by push and by email
(SMTP: a Gmail account with an app password in `SMTP_USER`/`SMTP_PASS`). Using the app lifts it. A warning that
reached them neither way is taken back and tried again. Still unused
7 days after the warning: every Koku row, the encryption key, the devices and the `public.users`
row are deleted. If another app's table still refers to that row, it stays and the rest goes.
A device that comes back gets 401 (or 409 from `/api/vault/sync` if the row stayed) and wipes
its copy. Migration 012 starts everyone's clock at the day it runs.

**Jobs.** Both run inside the server every 5 minutes. On a host that sleeps when idle, also
call `POST /api/jobs/run` with `Authorization: Bearer $CRON_SECRET` from an outside scheduler,
every 5 minutes, which also keeps it awake. It answers within 20 seconds (202 if still busy), since
cron-job.org gives up after 30, and lists what was sent, what failed and any job that broke (503).

**Name.** The visible name is `APP_NAME` in `frontend/src/lib/version.ts` and the two names in
`frontend/public/manifest.json`. Internal ids (`notepad` schema, cookies, storage keys) stay
as they are: changing them would sign everyone out and lose unsent edits.

**Days.** Calories and money are one section each and open on today. Entries can be added
for today and the past 7 days (`PAST_DAYS` in `frontend/src/lib/dates.ts`); older days are
read in *Detailed analysis*.

**Streaks.** Food and money each count days in a row. An empty day in the past week is asked
about: a fast or nothing spent keeps the run, forgotten breaks it (`frontend/src/lib/consistency.ts`).

**Database.** Shared with Thali (now switched off), kept apart by Postgres schema:

| Schema | Owner | Koku's use |
|---|---|---|
| `notepad` | Koku | everything it stores; created by `backend/migrations/*.sql`. Notes live sealed in `vault` |
| `public` | Thali | `users`: shared sign-in. `foods`: shared nutrition cache, new lookups are appended |

Never run `prisma db push` or `prisma migrate` here: Prisma would see Thali's other tables
as deleted. `backend/prisma.config.ts` leaves the URL out so those commands fail.

**Thali history.** `003_import_thali.sql` copied every user's days, foods, supplements and
weights, and `007_catch_up_from_thali.sql` brought over anything logged there later, at
sign-in. Since 2.0 nothing more is copied (`011_vault.sql` drops the catch-up): Thali is off,
and its copy would arrive unencrypted.

**Calories.** Targets use Thali's formula; training days can only raise protein, because the
activity level already covers exercise. Food lines match the user's own past entries, then
a built-in list (`frontend/src/lib/commonFoods.ts`), then USDA / Open Food Facts. The browser
asks those two directly (`frontend/src/lib/webFood.ts`), and the backend's search is the backup. USDA's
shared `DEMO_KEY` allows about ten lookups an hour; build the web app with `NEXT_PUBLIC_FDC_KEY` (free,
visible to anyone using the app) for more. A
database match is used unasked only if it contains every word typed. The amount is asked in
grams, ounces or pieces/cups, and every number can be overruled; the user's own numbers are
used from then on. The same dish twice on one day becomes one line. Only the very same name
counts: rice and fried rice stay apart.

**Fibre and fats.** Unsaturated is the fat that isn't saturated. A dish without these figures (older
lines, or a source that doesn't say) is filled in when shown, from the built-in list or a web lookup
kept on the device (`frontend/src/lib/foodDetails.ts`), and never written back: that would mark old
days as edited today. Fat of an unknown kind is shown as such. Targets: fibre 14 g per 1000 kcal,
saturated fat at most a tenth of the calories. The backend keeps saturated fat in `notepad.food_details`.

**Money.** One page per month. A card purchase is an expense on the day it is made; a *card
bill* only moves money to the card, so it is never counted as a second expense.
A card has a limit, a renewal date and a billing date. On the renewal date its spending starts again from zero and
the finished cycle becomes the bill (`frontend/src/lib/cards.ts`). From the billing date,
while a bill is unpaid, the app asks once a day; *Paid* records a card bill.
Income names where it was put. Paid back to a card (a refund, cashback), it is income and also
lowers what the card is owed: this cycle's spending first, then the bill.

**Loans.** Lent, borrowed, got back and paid back are transactions of their own. They count as
neither income nor expense, and add up to a balance per person (`frontend/src/lib/loans.ts`). A
written note is read line by line for them; the words, by language, are in
`frontend/src/lib/loanWords.ts`. Nothing is recorded unasked: the note offers it, the user picks
the account. The transaction keeps the note's id, and a line that changes later offers an update.
The note shows each person's balance, the same figure as Money's, and each line the day it was recorded.
Everyday words (`WEAK`: paid, sent, received …) count only with a person named, and not beside words of
spending or income.

**Weekly Rhythm.** Habits with a weekly goal, after the Weekly Rhythm Register of *The Compound
Effect* (`frontend/src/lib/habits.ts`, screens in `Rhythm.tsx`, `RhythmInsights.tsx`, `HabitEditor.tsx`).
History is never rewritten: a new goal is a `habit_goals` row from its week on, a pause or archive a
`habit_states` row from its day on, and every week is judged by the rows in force then. Days are one
`habit_logs` row per habit and day (`done`, or `rest`: left out on purpose). A week asks the goal less
days before the start, paused or rested; *net* is achieved − goal. Month figures cap each habit at its
goal, so extras never make up for another habit, and a week counts in the month of its Thursday. A
habit linked to Calories, Money, weight or supplements is done on the days those record it; those days
are worked out, never stored, so nothing is counted twice.

**Tours.** One short guided tour per section (`frontend/src/lib/tours.ts`, `components/Tour.tsx`),
shown once per device the first time the section opens, skippable, and replayed from Settings. A step
points at an element marked `data-tour="…"`; a step whose element is missing is told mid-screen, or left
out when `optional`. Renaming a marked element means updating its step (a test checks they match).

**Search.** One index over everything on the device (`frontend/src/lib/search.ts`), so it works
offline. Figures on top are totals of all that matched, not only of what is listed.

## Releasing

Raise `version` in both `package.json` files, add an entry at the top of
`frontend/src/lib/version.ts`, rebuild. Open apps ask `/version`, offer the update in a popup
and show the notes once. Add schema changes as another `backend/migrations/NNN_*.sql`; files
that have run are never edited.

## Tests

```sh
cd frontend && npm test
cd backend  && TEST_DATABASE_URL=postgresql://localhost/throwaway npm test
```

The backend tests need a local database containing `public.users` (plus stubs of the Thali
tables that `006` reads) and `npm run db:migrate`,
and refuse to run against anything that isn't local.
