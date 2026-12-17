-- The day a card's limit renews, kept apart from the day its bill is made.
ALTER TABLE notepad.money_sources
  ADD COLUMN renewal_day integer CHECK (renewal_day BETWEEN 1 AND 31);
