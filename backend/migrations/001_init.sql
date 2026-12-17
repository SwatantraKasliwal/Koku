-- Notepad's own tables, in their own Postgres schema. Nothing in "public" (Thali)
-- is altered; the only link is a foreign key to public.users.
--
-- Every table follows the same sync contract:
--   id          made by the client, so a page can be written offline
--   updated_at  last-write-wins clock
--   deleted_at  tombstone, so other devices learn about deletions
--   rev         server sequence, the "what changed since" cursor
-- The key is (user_id, id) and children reference (user_id, note_id), so the
-- database itself refuses a row that points into another user's notebook.

CREATE SEQUENCE notepad.rev_seq;

CREATE TABLE notepad.notes (
  user_id    uuid        NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  id         uuid        NOT NULL,
  type       text        NOT NULL CHECK (type IN ('normal', 'calorie', 'money')),
  title      text        NOT NULL DEFAULT '',
  content    text        NOT NULL DEFAULT '',
  note_date  date        NOT NULL,       -- calorie: the day. money: first of the month
  targets    jsonb,                      -- calorie pages: the daily targets in force that day
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  rev        bigint      NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX notes_rev ON notepad.notes (user_id, rev);

CREATE TABLE notepad.nutrition_profiles (
  user_id          uuid          NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  id               uuid          NOT NULL CHECK (id = user_id),   -- one per user
  sex              text          NOT NULL CHECK (sex IN ('male', 'female')),
  age              integer       NOT NULL,
  height_cm        numeric(5, 1) NOT NULL,
  weight_kg        numeric(5, 2) NOT NULL,
  target_weight_kg numeric(5, 2) NOT NULL,
  activity_level   numeric(4, 3) NOT NULL,
  training_days    integer       NOT NULL CHECK (training_days BETWEEN 0 AND 7),
  goal             text          NOT NULL CHECK (goal IN ('cut', 'maintain', 'bulk')),
  cal_target       integer       NOT NULL,
  protein_target   integer       NOT NULL,
  carb_target      integer       NOT NULL,
  fat_target       integer       NOT NULL,
  created_at       timestamptz   NOT NULL,
  updated_at       timestamptz   NOT NULL,
  deleted_at       timestamptz,
  rev              bigint        NOT NULL,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE notepad.supplement_entries (
  user_id    uuid        NOT NULL,
  id         uuid        NOT NULL,
  note_id    uuid        NOT NULL,
  name       text        NOT NULL,
  dose       text        NOT NULL DEFAULT '',
  taken      boolean     NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  rev        bigint      NOT NULL,
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, note_id) REFERENCES notepad.notes (user_id, id) ON DELETE CASCADE
);
CREATE INDEX supplement_entries_rev  ON notepad.supplement_entries (user_id, rev);
CREATE INDEX supplement_entries_note ON notepad.supplement_entries (user_id, note_id);

CREATE TABLE notepad.food_entries (
  user_id    uuid          NOT NULL,
  id         uuid          NOT NULL,
  note_id    uuid          NOT NULL,
  text       text          NOT NULL,     -- the line as written: "3 boiled eggs"
  food_name  text,                       -- the food it was matched to
  grams      numeric(8, 2),
  per100     jsonb,                      -- nutrition per 100 g, so an edited amount rescales offline
  calories   numeric(8, 2),              -- the line's own totals, frozen at entry
  protein    numeric(7, 2),
  carbs      numeric(7, 2),
  fat        numeric(7, 2),
  status     text          NOT NULL CHECK (status IN ('ok', 'pending', 'unknown')),
  created_at timestamptz   NOT NULL,
  updated_at timestamptz   NOT NULL,
  deleted_at timestamptz,
  rev        bigint        NOT NULL,
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, note_id) REFERENCES notepad.notes (user_id, id) ON DELETE CASCADE
);
CREATE INDEX food_entries_rev  ON notepad.food_entries (user_id, rev);
CREATE INDEX food_entries_note ON notepad.food_entries (user_id, note_id);

-- Where money comes from and goes through. Names only: never a card number.
CREATE TABLE notepad.money_sources (
  user_id    uuid        NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  id         uuid        NOT NULL,
  kind       text        NOT NULL CHECK (kind IN ('income', 'account', 'card')),
  name       text        NOT NULL,
  archived   boolean     NOT NULL DEFAULT false,  -- removed from pickers, still named in history
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  rev        bigint      NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX money_sources_rev ON notepad.money_sources (user_id, rev);

-- A card purchase is the expense. Paying the bill is a 'card_payment': it moves
-- money from source_id (an account) to card_id and is neither income nor expense,
-- so the same rupee is never counted twice.
CREATE TABLE notepad.transactions (
  user_id     uuid           NOT NULL,
  id          uuid           NOT NULL,
  note_id     uuid           NOT NULL,
  tx_date     date           NOT NULL,
  amount      numeric(14, 2) NOT NULL CHECK (amount > 0),
  description text           NOT NULL DEFAULT '',
  type        text           NOT NULL CHECK (type IN ('income', 'expense', 'card_payment')),
  source_id   uuid           NOT NULL,
  card_id     uuid,
  created_at  timestamptz    NOT NULL,
  updated_at  timestamptz    NOT NULL,
  deleted_at  timestamptz,
  rev         bigint         NOT NULL,
  PRIMARY KEY (user_id, id),
  CHECK ((type = 'card_payment') = (card_id IS NOT NULL)),
  FOREIGN KEY (user_id, note_id)   REFERENCES notepad.notes (user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, source_id) REFERENCES notepad.money_sources (user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, card_id)   REFERENCES notepad.money_sources (user_id, id) ON DELETE CASCADE
);
CREATE INDEX transactions_rev  ON notepad.transactions (user_id, rev);
CREATE INDEX transactions_note ON notepad.transactions (user_id, note_id);
