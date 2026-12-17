-- Money lent and borrowed: who it concerns, and the written note it was recorded from.
-- Loans are neither income nor expense. The app keeps a balance per person.
ALTER TABLE notepad.transactions DROP CONSTRAINT transactions_type_check;
ALTER TABLE notepad.transactions
  ADD CONSTRAINT transactions_type_check
    CHECK (type IN ('income', 'expense', 'card_payment', 'lent', 'borrowed', 'got_back', 'paid_back')),
  ADD COLUMN person text,
  ADD COLUMN from_note_id uuid,
  ADD CONSTRAINT transactions_from_note_fkey FOREIGN KEY (user_id, from_note_id)
    REFERENCES notepad.notes (user_id, id) ON DELETE CASCADE;
