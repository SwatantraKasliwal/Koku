-- Nightly reminders and the clean-up of abandoned accounts.

-- One row per device that turned reminders on. tz is the device's own time zone, so the
-- reminder arrives at 22:30 wherever the phone is. last_sent_on is that device's local date
-- of the last reminder: claiming it before sending means two runs never send twice.
CREATE TABLE notepad.push_subscriptions (
  endpoint     text        PRIMARY KEY,
  user_id      uuid        NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  p256dh       text        NOT NULL,
  auth         text        NOT NULL,
  tz           text        NOT NULL,
  last_sent_on date,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_subscriptions_user ON notepad.push_subscriptions (user_id);

-- When each person last used the app. 30 days without: warned (warned_at), then 7 days
-- later, still without: the account and everything in it is deleted. Using the app again
-- clears the warning.
--
-- The daily 22:30 email: tz is the time zone of the device they last used, email_daily
-- whether they want it, email_sent_on their local date of the last one (claimed before
-- sending, like push_subscriptions.last_sent_on).
CREATE TABLE notepad.activity (
  user_id       uuid        PRIMARY KEY REFERENCES public.users (id) ON DELETE CASCADE,
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  warned_at     timestamptz,
  tz            text,
  email_daily   boolean     NOT NULL DEFAULT true,
  email_sent_on date
);

-- Everyone starts the clock today: nobody is warned before 30 days after this runs.
INSERT INTO notepad.activity (user_id) SELECT id FROM public.users ON CONFLICT DO NOTHING;
