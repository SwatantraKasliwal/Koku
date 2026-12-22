-- End-to-end encryption. Rows are encrypted on the user's device; the server keeps only what
-- it needs to pass them between devices: which table, which id, when it changed, whether it
-- was deleted, and ciphertext it has no key for.
--
-- The plain tables from 001–010 are emptied for each user once their device has copied every
-- row into the vault (see backend/src/vault/legacy.ts). They stay, empty, as the record of
-- the old format.

-- The user's data key, wrapped by their passphrase and by their recovery key (see
-- frontend/src/lib/crypto.ts). Without one of those two it is random bytes.
CREATE TABLE notepad.vault_keys (
  user_id    uuid        PRIMARY KEY REFERENCES public.users (id) ON DELETE CASCADE,
  blob       jsonb       NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Every row of every table, sealed. Same sync contract as 001: the client makes the id,
-- updated_at decides which edit wins, deleted_at is the tombstone, rev is the cursor.
CREATE TABLE notepad.vault (
  user_id    uuid        NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  tbl        text        NOT NULL,
  id         uuid        NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  data       text        NOT NULL,
  rev        bigint      NOT NULL,
  PRIMARY KEY (user_id, tbl, id)
);
CREATE INDEX vault_rev ON notepad.vault (user_id, rev);

-- Thali is switched off: nothing is copied from it at sign-in any more. Its copy would arrive
-- unencrypted.
DROP FUNCTION IF EXISTS notepad.catch_up_from_thali(uuid);
