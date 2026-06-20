-- Internal financed-invoice registry — the anti-double-financing ledger.
--
-- This is the canonical DDL for the structural guarantee. Django generates the
-- equivalent migration (apps/verification/migrations/0001_initial.py); this file
-- documents the constraint that matters in plain SQL so it can be reviewed and
-- ported to any RDBMS. Shown in PostgreSQL dialect.
--
-- THE KEY LINE is the partial unique index at the bottom: at most ONE active
-- (pending|financed) financing may exist per invoice UUID, enforced by the
-- database. A second concurrent advance against the same CFDI fails with a
-- unique-violation — double-financing is impossible by construction, not by
-- application-level checking we might forget.

CREATE TABLE verification_financedinvoice (
    id              BIGSERIAL    PRIMARY KEY,
    invoice_uuid    VARCHAR(36)  NOT NULL,          -- CFDI folio fiscal (UUID)
    issuer_rfc      VARCHAR(13)  NOT NULL,          -- emisor (Mexican exporter)
    recipient_rfc   VARCHAR(13)  NOT NULL,          -- receptor (buyer)
    amount          NUMERIC(20,2) NOT NULL,
    currency        VARCHAR(8)   NOT NULL DEFAULT 'MXN',
    status          VARCHAR(12)  NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','financed','repaid','cancelled')),
    lender          VARCHAR(120) NOT NULL,
    rug_aviso_ref   VARCHAR(120) NOT NULL DEFAULT '', -- RUG aviso preventivo, once filed
    advance_amount  NUMERIC(20,2),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    financed_at     TIMESTAMPTZ,
    closed_at       TIMESTAMPTZ                      -- set when repaid or cancelled
);

-- Lookups by UUID (gate) and by issuer+UUID (RUG cross-ref).
CREATE INDEX idx_financed_invoice_uuid        ON verification_financedinvoice (invoice_uuid);
CREATE INDEX idx_financed_invoice_issuer_uuid ON verification_financedinvoice (issuer_rfc, invoice_uuid);

-- ★ The structural anti-double-financing guarantee ★
-- Only one ACTIVE financing per invoice; repaid/cancelled rows are excluded so a
-- UUID can be legitimately re-financed only after the prior financing closes out.
CREATE UNIQUE INDEX uniq_active_financing_per_invoice_uuid
    ON verification_financedinvoice (invoice_uuid)
    WHERE status IN ('pending','financed');
