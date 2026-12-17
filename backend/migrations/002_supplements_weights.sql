-- Supplements become daily commitments: one row each, due every day from start_date
-- to end_date (null = still going), and one supplement_logs row per day ticked.
-- They replace supplement_entries, which held a separate copy on every page. That
-- table is left in place, unused, as the record of what was converted below.
-- Same sync contract as 001.

CREATE TABLE notepad.supplements (
  user_id    uuid        NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  id         uuid        NOT NULL,
  name       text        NOT NULL,
  dose       text        NOT NULL DEFAULT '',
  nutrition  jsonb,                      -- calories and macros of one dose, when it has any
  start_date date        NOT NULL,
  end_date   date,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  rev        bigint      NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX supplements_rev ON notepad.supplements (user_id, rev);

-- dose and nutrition are copied at the tick, so changing a dose never rewrites the past.
CREATE TABLE notepad.supplement_logs (
  user_id       uuid        NOT NULL,
  id            uuid        NOT NULL,
  supplement_id uuid        NOT NULL,
  log_date      date        NOT NULL,
  dose          text        NOT NULL DEFAULT '',
  nutrition     jsonb,
  created_at    timestamptz NOT NULL,
  updated_at    timestamptz NOT NULL,
  deleted_at    timestamptz,
  rev           bigint      NOT NULL,
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, supplement_id) REFERENCES notepad.supplements (user_id, id) ON DELETE CASCADE
);
CREATE INDEX supplement_logs_rev ON notepad.supplement_logs (user_id, rev);

CREATE TABLE notepad.weight_logs (
  user_id    uuid          NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  id         uuid          NOT NULL,
  log_date   date          NOT NULL,
  weight_kg  numeric(5, 2) NOT NULL,
  created_at timestamptz   NOT NULL,
  updated_at timestamptz   NOT NULL,
  deleted_at timestamptz,
  rev        bigint        NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX weight_logs_rev ON notepad.weight_logs (user_id, rev);
