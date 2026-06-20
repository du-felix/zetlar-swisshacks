-- =============================================================================
--  fiat-orchestration schema
--  Written for SQLite (stdlib, zero-dep runnable) but standard enough to port
--  to Postgres (swap AUTOINCREMENT/text-decimal notes below). The constraints
--  are the point: they make double-allocation, duplicate webhooks, and
--  double-settlement *structurally impossible*, not merely guarded in code.
--
--  Money is stored as TEXT to preserve Decimal precision (SQLite has no exact
--  decimal type; in Postgres use NUMERIC(20,8)).
-- =============================================================================

PRAGMA foreign_keys = ON;

-- 1:1 vIBAN per invoice. UNIQUE(invoice_id) enforces "one dedicated account
-- per financed invoice" — you cannot allocate two vIBANs for the same invoice.
CREATE TABLE IF NOT EXISTS virtual_accounts (
    id                   TEXT PRIMARY KEY,
    invoice_id           TEXT NOT NULL UNIQUE,
    exporter_id          TEXT NOT NULL,
    provider             TEXT NOT NULL,
    currency             TEXT NOT NULL,
    status               TEXT NOT NULL CHECK (status IN ('REQUESTED','ALLOCATED','CLOSED')),
    iban                 TEXT,
    provider_account_ref TEXT,
    created_at           TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_intents (
    id                  TEXT PRIMARY KEY,
    invoice_id          TEXT NOT NULL UNIQUE,
    virtual_account_id  TEXT NOT NULL REFERENCES virtual_accounts(id),
    expected_amount     TEXT NOT NULL CHECK (CAST(expected_amount AS REAL) > 0),
    currency            TEXT NOT NULL,
    payout_currency     TEXT NOT NULL,
    fee_bps             INTEGER NOT NULL DEFAULT 300 CHECK (fee_bps >= 0),
    status              TEXT NOT NULL CHECK (status IN (
                            'AWAITING_FUNDS','FUNDS_RECEIVED','RECONCILED','EXCEPTION',
                            'SETTLING','SETTLED','PAYING_OUT','PAID_OUT')),
    due_date            TEXT,
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL
);

-- Idempotency for inbound partner webhooks. UNIQUE(provider, provider_event_id)
-- means a re-delivered webhook is a no-op insert conflict, not a second credit.
CREATE TABLE IF NOT EXISTS webhook_events (
    id                   TEXT PRIMARY KEY,
    provider             TEXT NOT NULL,
    provider_event_id    TEXT NOT NULL,
    virtual_account_ref  TEXT NOT NULL,
    amount               TEXT NOT NULL CHECK (CAST(amount AS REAL) >= 0),
    currency             TEXT NOT NULL,
    signature_ok         INTEGER NOT NULL CHECK (signature_ok IN (0,1)),
    payload              TEXT NOT NULL,
    received_at          TEXT NOT NULL,
    processed            INTEGER NOT NULL DEFAULT 0 CHECK (processed IN (0,1)),
    UNIQUE (provider, provider_event_id)
);

-- THE anti-double-settlement constraint. One row per (intent, leg); a retry must
-- UPDATE the existing row, never INSERT a second one. You physically cannot
-- record the same on-chain leg twice for the same invoice.
CREATE TABLE IF NOT EXISTS settlements (
    id                  TEXT PRIMARY KEY,
    payment_intent_id   TEXT NOT NULL REFERENCES payment_intents(id),
    leg                 TEXT NOT NULL CHECK (leg IN ('FIAT_TO_RLUSD','RLUSD_TO_MXNB')),
    status              TEXT NOT NULL CHECK (status IN ('PENDING','SUBMITTED','CONFIRMED','FAILED')),
    src_amount          TEXT NOT NULL,
    src_currency        TEXT NOT NULL,
    dst_amount          TEXT NOT NULL,
    dst_currency        TEXT NOT NULL,
    provider_ref        TEXT,
    onchain_tx          TEXT,
    attempts            INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL,
    UNIQUE (payment_intent_id, leg)
);

-- Append-only double-entry ledger. We never UPDATE/DELETE these rows; the
-- balance of any account is the running sum of its entries.
CREATE TABLE IF NOT EXISTS ledger_entries (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,   -- Postgres: GENERATED ALWAYS AS IDENTITY
    journal_id  TEXT NOT NULL,
    account     TEXT NOT NULL,
    direction   TEXT NOT NULL CHECK (direction IN ('DEBIT','CREDIT')),
    amount      TEXT NOT NULL CHECK (CAST(amount AS REAL) >= 0),
    currency    TEXT NOT NULL,
    intent_id   TEXT NOT NULL,
    memo        TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_ledger_journal ON ledger_entries(journal_id);
CREATE INDEX IF NOT EXISTS ix_ledger_intent  ON ledger_entries(intent_id);

-- Outbox: side effects (on-chain settle / payout) are enqueued transactionally
-- with the state change, then dispatched once. UNIQUE(dedupe_key) means the same
-- action cannot be enqueued twice — the second guard behind the settlements
-- unique constraint.
CREATE TABLE IF NOT EXISTS outbox (
    id          TEXT PRIMARY KEY,
    intent_id   TEXT NOT NULL REFERENCES payment_intents(id),
    action      TEXT NOT NULL CHECK (action IN ('SETTLE','PAYOUT')),
    dedupe_key  TEXT NOT NULL UNIQUE,
    status      TEXT NOT NULL CHECK (status IN ('PENDING','DISPATCHED','DONE','FAILED')),
    payload     TEXT NOT NULL DEFAULT '{}',
    attempts    INTEGER NOT NULL DEFAULT 0,
    last_error  TEXT,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);

-- Append-only audit trail of every state transition across all aggregates.
CREATE TABLE IF NOT EXISTS audit_events (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    aggregate_type  TEXT NOT NULL,
    aggregate_id    TEXT NOT NULL,
    from_state      TEXT,
    to_state        TEXT,
    detail          TEXT NOT NULL DEFAULT '',
    created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_audit_aggregate ON audit_events(aggregate_type, aggregate_id);
