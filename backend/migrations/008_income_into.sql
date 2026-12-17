-- Where income was put: an account, or a card it was paid back to (a refund, cashback).
-- NULL on everything else, and on income from before this was asked.
ALTER TABLE notepad.transactions
  ADD COLUMN into_id uuid,
  ADD CONSTRAINT transactions_into_only_income CHECK (into_id IS NULL OR type = 'income'),
  ADD CONSTRAINT transactions_into_fkey FOREIGN KEY (user_id, into_id)
    REFERENCES notepad.money_sources (user_id, id) ON DELETE CASCADE;
