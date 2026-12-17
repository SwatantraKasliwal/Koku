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
browser  memory ⇄ IndexedDB ──/api/sync──▶ Next.js ──proxy──▶ Express ──▶ Postgres
```

- `frontend/`: Next.js, React, Tailwind. All screens are one document at `/`.
- `backend/`: Express, Prisma, zod. Sign-in, sessions, CSRF, rate limits and food search
  are carried over from Thali.

**Sync.** Edits are written to IndexedDB immediately, marked dirty and sent in the
background (`frontend/src/lib/store.ts`). The server keeps the latest edit of each row and
returns everything changed since the client's cursor (`backend/src/sync/`).
To add a synced field: a migration, `backend/src/sync/tables.ts`, `frontend/src/lib/types.ts`.

**Name.** The visible name is `APP_NAME` in `frontend/src/lib/version.ts` and the two names in
`frontend/public/manifest.json`. Internal ids (`notepad` schema, cookies, storage keys) stay
as they are: changing them would sign everyone out and lose unsent edits.

**Days.** Calories and money are one section each and open on today. Entries can be added
for today and the past 7 days (`PAST_DAYS` in `frontend/src/lib/dates.ts`); older days are
read in *Detailed analysis*.

**Streaks.** Food and money each count days in a row. An empty day in the past week is asked
about: a fast or nothing spent keeps the run, forgotten breaks it (`frontend/src/lib/consistency.ts`).

**Database.** Shared with Thali, kept apart by Postgres schema:

| Schema | Owner | Koku's use |
|---|---|---|
| `notepad` | Koku | everything it stores; created by `backend/migrations/*.sql` |
| `public` | Thali | `users`: shared sign-in. `profiles`: read only, pre-fills onboarding. `foods`: shared nutrition cache, new lookups are appended |

Never run `prisma db push` or `prisma migrate` here: Prisma would see Thali's other tables
as deleted. `backend/prisma.config.ts` leaves the URL out so those commands fail.

**Thali history.** `003_import_thali.sql` copied every user's days, foods, supplements and
weights. `007_catch_up_from_thali.sql` brings over anything logged there since: for everyone
when it first runs, then for each user at sign-in. Thali's tables are only read. What was
changed or deleted in Koku stays so, and a day with food written in Koku takes none from Thali.

**Calories.** Targets use Thali's formula; training days can only raise protein, because the
activity level already covers exercise. Food lines match the user's own past entries, then
a built-in list (`frontend/src/lib/commonFoods.ts`), then USDA / Open Food Facts. A
database match is used unasked only if it contains every word typed. The amount is asked in
grams, ounces or pieces/cups, and every number can be overruled; the user's own numbers are
used from then on. The same dish twice on one day becomes one line. Only the very same name
counts: rice and fried rice stay apart.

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

The backend tests need a local database containing Thali's tables plus `npm run db:migrate`,
and refuse to run against anything that isn't local.
