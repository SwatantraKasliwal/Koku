-- Weekly Rhythm: habits, the weekly goal in force each week, their dated status, and the
-- days they were done. Same sync contract as 001.
--
-- History is never rewritten: a new goal is a new habit_goals row from its week on, a pause
-- is a new habit_states row from its day on. Reports read the row in force at the time.

CREATE TABLE notepad.habits (
  user_id     uuid        NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  id          uuid        NOT NULL,
  name        text        NOT NULL,
  description text        NOT NULL DEFAULT '',
  category    text        NOT NULL CHECK (category IN ('fitness', 'health', 'learning', 'productivity', 'growth', 'finance', 'other')),
  start_date  date        NOT NULL,
  -- Done automatically on days another part of the app records it. null = ticked by hand only.
  link        text        CHECK (link IN ('food', 'money', 'weight', 'supplements')),
  created_at  timestamptz NOT NULL,
  updated_at  timestamptz NOT NULL,
  deleted_at  timestamptz,
  rev         bigint      NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX habits_rev ON notepad.habits (user_id, rev);

-- The goal from week_start (a Monday) on, until a later row. weekdays: bit 0 = Monday …
-- bit 6 = Sunday; 0 = any days of the week. With days chosen, target is how many.
CREATE TABLE notepad.habit_goals (
  user_id    uuid        NOT NULL,
  id         uuid        NOT NULL,
  habit_id   uuid        NOT NULL,
  week_start date        NOT NULL CHECK (extract(isodow FROM week_start) = 1),
  target     integer     NOT NULL CHECK (target BETWEEN 1 AND 7),
  weekdays   integer     NOT NULL DEFAULT 0 CHECK (weekdays BETWEEN 0 AND 127),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  rev        bigint      NOT NULL,
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, habit_id) REFERENCES notepad.habits (user_id, id) ON DELETE CASCADE
);
CREATE INDEX habit_goals_rev ON notepad.habit_goals (user_id, rev);
CREATE UNIQUE INDEX habit_goals_week ON notepad.habit_goals (user_id, habit_id, week_start) WHERE deleted_at IS NULL;

-- Status from state_date on: active, paused or archived. Before a habit's first row it is active.
CREATE TABLE notepad.habit_states (
  user_id    uuid        NOT NULL,
  id         uuid        NOT NULL,
  habit_id   uuid        NOT NULL,
  state_date date        NOT NULL,
  status     text        NOT NULL CHECK (status IN ('active', 'paused', 'archived')),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  rev        bigint      NOT NULL,
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, habit_id) REFERENCES notepad.habits (user_id, id) ON DELETE CASCADE
);
CREATE INDEX habit_states_rev ON notepad.habit_states (user_id, rev);
CREATE UNIQUE INDEX habit_states_day ON notepad.habit_states (user_id, habit_id, state_date) WHERE deleted_at IS NULL;

-- One row per habit and day: 'done', or 'rest' (left out on purpose, never counted as missed).
-- Undoing a tick is a tombstone. Days done automatically (habits.link) are not stored here.
CREATE TABLE notepad.habit_logs (
  user_id    uuid        NOT NULL,
  id         uuid        NOT NULL,
  habit_id   uuid        NOT NULL,
  log_date   date        NOT NULL,
  status     text        NOT NULL CHECK (status IN ('done', 'rest')),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  rev        bigint      NOT NULL,
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, habit_id) REFERENCES notepad.habits (user_id, id) ON DELETE CASCADE
);
CREATE INDEX habit_logs_rev ON notepad.habit_logs (user_id, rev);
CREATE UNIQUE INDEX habit_logs_day ON notepad.habit_logs (user_id, habit_id, log_date) WHERE deleted_at IS NULL;
