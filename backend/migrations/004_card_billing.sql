-- A card's limit and the day of the month its cycle renews. Both optional.
ALTER TABLE notepad.money_sources
  ADD COLUMN credit_limit numeric(14, 2) CHECK (credit_limit > 0),
  ADD COLUMN billing_day  integer        CHECK (billing_day BETWEEN 1 AND 31);
