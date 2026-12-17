-- What a day without entries means, as answered by the user: 'none' (a fast, or nothing
-- spent: the day counts as tracked) or 'forgot' (it doesn't, and isn't asked about again).
-- Same sync contract as 001.
CREATE TABLE notepad.day_marks (
  user_id    uuid        NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  id         uuid        NOT NULL,
  tracker    text        NOT NULL CHECK (tracker IN ('calorie', 'money')),
  mark_date  date        NOT NULL,
  answer     text        NOT NULL CHECK (answer IN ('none', 'forgot')),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  rev        bigint      NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX day_marks_rev ON notepad.day_marks (user_id, rev);

-- Whole days fasted in Thali: breakfast, lunch and dinner all marked, and no food.
-- Thali is only read. The id matches frontend/src/lib/consistency.ts.
INSERT INTO notepad.day_marks (user_id, id, tracker, mark_date, answer, created_at, updated_at, rev)
SELECT f.user_id, ('fa000000-0000-4000-8000-0000' || to_char(f.log_date, 'YYYYMMDD'))::uuid, 'calorie', f.log_date, 'none',
       f.log_date, f.log_date, nextval('notepad.rev_seq')
FROM public.fast_logs f
WHERE f.meal::text IN ('Breakfast', 'Lunch', 'Dinner')
  AND NOT EXISTS (SELECT 1 FROM public.food_logs l WHERE l.user_id = f.user_id AND l.log_date = f.log_date)
GROUP BY f.user_id, f.log_date
HAVING count(DISTINCT f.meal) = 3
ON CONFLICT DO NOTHING;
