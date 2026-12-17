-- One-time copy of every Thali user's calorie history into Notepad: targets, food,
-- supplements and weights. Thali's tables are only read. Anything the user already
-- has in Notepad wins (ON CONFLICT DO NOTHING).
--
-- Ids are derived from Thali's, with the digits a valid UUID needs. They only have to
-- be unique per user. The date-based ones match frontend/src/lib/notes.ts.

-- Targets. Thali never asked for a target weight or training days: the current weight
-- and 0 stand in until the user edits them in Settings. The targets are Thali's own.
INSERT INTO notepad.nutrition_profiles
  (user_id, id, sex, age, height_cm, weight_kg, target_weight_kg, activity_level, training_days, goal,
   cal_target, protein_target, carb_target, fat_target, created_at, updated_at, rev)
SELECT id, id, sex::text, age, height_cm, weight_kg, weight_kg, activity_level, 0, goal::text,
       cal_target, protein_target, carb_target, fat_target,
       date_trunc('milliseconds', created_at), date_trunc('milliseconds', created_at), nextval('notepad.rev_seq')
FROM public.profiles
ON CONFLICT DO NOTHING;

-- One page per day with food, unless the user already has a page for that day.
INSERT INTO notepad.notes (user_id, id, type, note_date, targets, created_at, updated_at, rev)
SELECT d.user_id, ('ca000000-0000-4000-8000-0000' || to_char(d.log_date, 'YYYYMMDD'))::uuid, 'calorie', d.log_date,
       jsonb_build_object('cal', p.cal_target, 'protein', p.protein_target, 'carbs', p.carb_target, 'fat', p.fat_target),
       d.first, d.first, nextval('notepad.rev_seq')
FROM (
  SELECT user_id, log_date, date_trunc('milliseconds', min(created_at)) AS first
  FROM public.food_logs GROUP BY user_id, log_date
) d
JOIN public.profiles p ON p.id = d.user_id
WHERE NOT EXISTS (
  SELECT 1 FROM notepad.notes n
  WHERE n.user_id = d.user_id AND n.type = 'calorie' AND n.note_date = d.log_date AND n.deleted_at IS NULL
)
ON CONFLICT DO NOTHING;

-- Food lines, written the way they would be typed: "150 g Paneer".
INSERT INTO notepad.food_entries
  (user_id, id, note_id, text, food_name, grams, per100, calories, protein, carbs, fat, status, created_at, updated_at, rev)
SELECT l.user_id, ('f0000000-0000-4000-8000-' || lpad(to_hex(l.id), 12, '0'))::uuid, n.id,
       left(trim_scale(l.quantity_g) || ' g ' || btrim(f.name), 200), left(btrim(f.name), 160), l.quantity_g,
       jsonb_build_object('cal', f.calories_per_100g, 'protein', f.protein, 'carbs', f.carbs, 'fat', f.fat),
       l.calories, l.protein, l.carbs, l.fat, 'ok',
       date_trunc('milliseconds', l.created_at), date_trunc('milliseconds', l.created_at), nextval('notepad.rev_seq')
FROM public.food_logs l
JOIN public.foods f ON f.id = l.food_id
JOIN LATERAL (
  SELECT id FROM notepad.notes n
  WHERE n.user_id = l.user_id AND n.type = 'calorie' AND n.note_date = l.log_date AND n.deleted_at IS NULL
  ORDER BY n.created_at LIMIT 1
) n ON true
ORDER BY l.id
ON CONFLICT DO NOTHING;

-- Supplements with the dose now in force. One deleted the day it was added, and never
-- taken, was a slip: left out.
INSERT INTO notepad.supplements
  (user_id, id, name, dose, nutrition, start_date, end_date, created_at, updated_at, rev)
SELECT s.user_id, (lpad(to_hex(s.id), 8, '0') || '-0000-4000-8000-000000000000')::uuid, left(s.name, 80),
       left(trim_scale(v.amount) || ' ' || s.unit, 40),
       CASE WHEN v.calories + v.protein + v.carbs + v.fat > 0
            THEN jsonb_build_object('cal', v.calories, 'protein', v.protein, 'carbs', v.carbs, 'fat', v.fat) END,
       s.start_date, s.end_date,
       date_trunc('milliseconds', s.created_at), date_trunc('milliseconds', s.created_at), nextval('notepad.rev_seq')
FROM public.supplements s
JOIN LATERAL (
  SELECT * FROM public.supplement_versions v WHERE v.supplement_id = s.id ORDER BY effective_from DESC LIMIT 1
) v ON true
WHERE s.end_date IS NULL OR s.end_date >= s.start_date
   OR EXISTS (SELECT 1 FROM public.supplement_logs l WHERE l.supplement_id = s.id)
ON CONFLICT DO NOTHING;

INSERT INTO notepad.supplement_logs
  (user_id, id, supplement_id, log_date, dose, nutrition, created_at, updated_at, rev)
SELECT l.user_id, (lpad(to_hex(s.id), 8, '0') || '-0000-4000-8000-0000' || to_char(l.log_date, 'YYYYMMDD'))::uuid,
       (lpad(to_hex(s.id), 8, '0') || '-0000-4000-8000-000000000000')::uuid, l.log_date,
       left(trim_scale(l.amount) || ' ' || s.unit, 40),
       CASE WHEN l.calories + l.protein + l.carbs + l.fat > 0
            THEN jsonb_build_object('cal', l.calories, 'protein', l.protein, 'carbs', l.carbs, 'fat', l.fat) END,
       date_trunc('milliseconds', l.created_at), date_trunc('milliseconds', l.created_at), nextval('notepad.rev_seq')
FROM public.supplement_logs l
JOIN public.supplements s ON s.id = l.supplement_id
ON CONFLICT DO NOTHING;

INSERT INTO notepad.weight_logs (user_id, id, log_date, weight_kg, created_at, updated_at, rev)
SELECT user_id, ('ee000000-0000-4000-8000-0000' || to_char(log_date, 'YYYYMMDD'))::uuid, log_date, weight_kg,
       log_date, log_date, nextval('notepad.rev_seq')
FROM public.weight_logs
ON CONFLICT DO NOTHING;

-- Supplements already written on Notepad pages: one row per name, due from its first
-- page on. A name still taken in Thali is the same supplement, so its ticks join that one.
CREATE TEMP TABLE page_supplements ON COMMIT DROP AS
SELECT e.user_id, lower(btrim(e.name)) AS key, e.name, e.dose, e.taken, n.note_date, e.created_at,
       max(n.note_date) OVER (PARTITION BY e.user_id) AS last_page
FROM notepad.supplement_entries e
JOIN notepad.notes n ON n.user_id = e.user_id AND n.id = e.note_id
WHERE e.deleted_at IS NULL AND n.deleted_at IS NULL AND btrim(e.name) <> '';

INSERT INTO notepad.supplements (user_id, id, name, dose, start_date, end_date, created_at, updated_at, rev)
SELECT p.user_id, gen_random_uuid(), (array_agg(p.name ORDER BY p.note_date DESC))[1],
       (array_agg(p.dose ORDER BY p.note_date DESC))[1], min(p.note_date),
       CASE WHEN max(p.note_date) < max(p.last_page) THEN max(p.note_date) END,
       min(p.created_at), min(p.created_at), nextval('notepad.rev_seq')
FROM page_supplements p
WHERE NOT EXISTS (
  SELECT 1 FROM notepad.supplements s
  WHERE s.user_id = p.user_id AND lower(btrim(s.name)) = p.key AND s.end_date IS NULL
)
GROUP BY p.user_id, p.key;

INSERT INTO notepad.supplement_logs
  (user_id, id, supplement_id, log_date, dose, nutrition, created_at, updated_at, rev)
SELECT p.user_id, (left(s.id::text, 28) || to_char(p.note_date, 'YYYYMMDD'))::uuid, s.id, p.note_date, s.dose, s.nutrition,
       p.created_at, p.created_at, nextval('notepad.rev_seq')
FROM page_supplements p
JOIN LATERAL (
  SELECT * FROM notepad.supplements s
  WHERE s.user_id = p.user_id AND lower(btrim(s.name)) = p.key
  ORDER BY s.end_date IS NULL DESC LIMIT 1
) s ON true
WHERE p.taken AND p.note_date <= current_date
ON CONFLICT DO NOTHING;
