-- Brings over what one user logged in Thali after 003 copied everybody's history.
-- Runs for everyone now, then for each user as they sign in, so moving from Thali
-- loses nothing. Same ids as 003 and 006: running it again adds nothing, and what was
-- changed or deleted in Koku stays that way. Thali is only read.
CREATE FUNCTION notepad.catch_up_from_thali(who uuid) RETURNS void LANGUAGE sql AS $$
  -- The lock sync takes (sync.service.ts): no device may read past these rows.
  SELECT pg_advisory_xact_lock(hashtextextended(who::text, 0));

  INSERT INTO notepad.nutrition_profiles
    (user_id, id, sex, age, height_cm, weight_kg, target_weight_kg, activity_level, training_days, goal,
     cal_target, protein_target, carb_target, fat_target, created_at, updated_at, rev)
  SELECT id, id, sex::text, age, height_cm, weight_kg, weight_kg, activity_level, 0, goal::text,
         cal_target, protein_target, carb_target, fat_target,
         date_trunc('milliseconds', created_at), date_trunc('milliseconds', created_at), nextval('notepad.rev_seq')
  FROM public.profiles WHERE id = who
  ON CONFLICT DO NOTHING;

  INSERT INTO notepad.notes (user_id, id, type, note_date, targets, created_at, updated_at, rev)
  SELECT who, ('ca000000-0000-4000-8000-0000' || to_char(d.log_date, 'YYYYMMDD'))::uuid, 'calorie', d.log_date,
         jsonb_build_object('cal', p.cal_target, 'protein', p.protein_target, 'carbs', p.carb_target, 'fat', p.fat_target),
         d.first, d.first, nextval('notepad.rev_seq')
  FROM (
    SELECT log_date, date_trunc('milliseconds', min(created_at)) AS first
    FROM public.food_logs WHERE user_id = who GROUP BY log_date
  ) d
  JOIN public.profiles p ON p.id = who
  WHERE NOT EXISTS (
    SELECT 1 FROM notepad.notes n
    WHERE n.user_id = who AND n.type = 'calorie' AND n.note_date = d.log_date AND n.deleted_at IS NULL
  )
  ON CONFLICT DO NOTHING;

  -- A day with food written in Koku itself is left alone: the same meals may be in both.
  INSERT INTO notepad.food_entries
    (user_id, id, note_id, text, food_name, grams, per100, calories, protein, carbs, fat, status, created_at, updated_at, rev)
  SELECT who, ('f0000000-0000-4000-8000-' || lpad(to_hex(l.id), 12, '0'))::uuid, n.id,
         left(trim_scale(l.quantity_g) || ' g ' || btrim(f.name), 200), left(btrim(f.name), 160), l.quantity_g,
         jsonb_build_object('cal', f.calories_per_100g, 'protein', f.protein, 'carbs', f.carbs, 'fat', f.fat),
         l.calories, l.protein, l.carbs, l.fat, 'ok',
         date_trunc('milliseconds', l.created_at), date_trunc('milliseconds', l.created_at), nextval('notepad.rev_seq')
  FROM public.food_logs l
  JOIN public.foods f ON f.id = l.food_id
  JOIN LATERAL (
    SELECT id FROM notepad.notes n
    WHERE n.user_id = who AND n.type = 'calorie' AND n.note_date = l.log_date AND n.deleted_at IS NULL
    ORDER BY n.created_at LIMIT 1
  ) n ON true
  WHERE l.user_id = who
    AND NOT EXISTS (
      SELECT 1 FROM notepad.food_entries e
      JOIN notepad.notes en ON en.user_id = who AND en.id = e.note_id
      WHERE e.user_id = who AND en.note_date = l.log_date AND e.deleted_at IS NULL
        AND e.id::text NOT LIKE 'f0000000-0000-4000-8000-%'
    )
  ORDER BY l.id
  ON CONFLICT DO NOTHING;

  -- A supplement already added in Koku under the same name is the same supplement.
  INSERT INTO notepad.supplements
    (user_id, id, name, dose, nutrition, start_date, end_date, created_at, updated_at, rev)
  SELECT who, (lpad(to_hex(s.id), 8, '0') || '-0000-4000-8000-000000000000')::uuid, left(s.name, 80),
         left(trim_scale(v.amount) || ' ' || s.unit, 40),
         CASE WHEN v.calories + v.protein + v.carbs + v.fat > 0
              THEN jsonb_build_object('cal', v.calories, 'protein', v.protein, 'carbs', v.carbs, 'fat', v.fat) END,
         s.start_date, s.end_date,
         date_trunc('milliseconds', s.created_at), date_trunc('milliseconds', s.created_at), nextval('notepad.rev_seq')
  FROM public.supplements s
  JOIN LATERAL (
    SELECT * FROM public.supplement_versions v WHERE v.supplement_id = s.id ORDER BY effective_from DESC LIMIT 1
  ) v ON true
  WHERE s.user_id = who
    AND (s.end_date IS NULL OR s.end_date >= s.start_date
         OR EXISTS (SELECT 1 FROM public.supplement_logs l WHERE l.supplement_id = s.id))
    AND NOT EXISTS (
      SELECT 1 FROM notepad.supplements k
      WHERE k.user_id = who AND k.deleted_at IS NULL AND k.end_date IS NULL
        AND lower(btrim(k.name)) = lower(btrim(s.name))
    )
  ON CONFLICT DO NOTHING;

  INSERT INTO notepad.supplement_logs
    (user_id, id, supplement_id, log_date, dose, nutrition, created_at, updated_at, rev)
  SELECT who, (lpad(to_hex(s.id), 8, '0') || '-0000-4000-8000-0000' || to_char(l.log_date, 'YYYYMMDD'))::uuid,
         k.id, l.log_date, left(trim_scale(l.amount) || ' ' || s.unit, 40),
         CASE WHEN l.calories + l.protein + l.carbs + l.fat > 0
              THEN jsonb_build_object('cal', l.calories, 'protein', l.protein, 'carbs', l.carbs, 'fat', l.fat) END,
         date_trunc('milliseconds', l.created_at), date_trunc('milliseconds', l.created_at), nextval('notepad.rev_seq')
  FROM public.supplement_logs l
  JOIN public.supplements s ON s.id = l.supplement_id
  JOIN notepad.supplements k ON k.user_id = who
    AND k.id = (lpad(to_hex(s.id), 8, '0') || '-0000-4000-8000-000000000000')::uuid
  WHERE l.user_id = who
  ON CONFLICT DO NOTHING;

  INSERT INTO notepad.weight_logs (user_id, id, log_date, weight_kg, created_at, updated_at, rev)
  SELECT who, ('ee000000-0000-4000-8000-0000' || to_char(log_date, 'YYYYMMDD'))::uuid, log_date, weight_kg,
         log_date, log_date, nextval('notepad.rev_seq')
  FROM public.weight_logs WHERE user_id = who
  ON CONFLICT DO NOTHING;

  INSERT INTO notepad.day_marks (user_id, id, tracker, mark_date, answer, created_at, updated_at, rev)
  SELECT who, ('fa000000-0000-4000-8000-0000' || to_char(f.log_date, 'YYYYMMDD'))::uuid, 'calorie', f.log_date, 'none',
         f.log_date, f.log_date, nextval('notepad.rev_seq')
  FROM public.fast_logs f
  WHERE f.user_id = who AND f.meal::text IN ('Breakfast', 'Lunch', 'Dinner')
    AND NOT EXISTS (SELECT 1 FROM public.food_logs l WHERE l.user_id = who AND l.log_date = f.log_date)
  GROUP BY f.log_date
  HAVING count(DISTINCT f.meal) = 3
  ON CONFLICT DO NOTHING;
$$;

SELECT notepad.catch_up_from_thali(id) FROM public.profiles;
