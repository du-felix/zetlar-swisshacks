"""Persistence: a thin typed repository over stdlib sqlite3.

The schema (schema.sql) carries the real constraints. This layer maps rows to
the domain dataclasses and exposes a small, explicit API. `transaction()` lets
the orchestrator commit a state change and its outbox row atomically — the
crux of the outbox pattern.
"""
from __future__ import annotations

import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Iterable, Iterator, Optional

from .domain import (
    Currency,
    IntentStatus,
    LedgerEntry,
    Money,
    OutboxAction,
    OutboxRecord,
    OutboxStatus,
    PaymentIntent,
    Settlement,
    SettlementLeg,
    SettlementStatus,
    VAccountStatus,
    VirtualAccount,
    WebhookEvent,
)

_SCHEMA = (Path(__file__).parent / "schema.sql").read_text(encoding="utf-8")


def now() -> datetime:
    return datetime.now(timezone.utc)


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:20]}"


def _iso(dt: Optional[datetime]) -> Optional[str]:
    return dt.isoformat() if dt else None


def _dt(s: Optional[str]) -> Optional[datetime]:
    return datetime.fromisoformat(s) if s else None


class DuplicateError(RuntimeError):
    """Raised when a UNIQUE constraint rejects an insert (idempotency hit)."""


class Database:
    def __init__(self, path: str = ":memory:") -> None:
        self.conn = sqlite3.connect(path)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA foreign_keys = ON")
        self.conn.executescript(_SCHEMA)

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        try:
            yield self.conn
            self.conn.commit()
        except Exception:
            self.conn.rollback()
            raise

    def close(self) -> None:  # pragma: no cover
        self.conn.close()


class Repository:
    """Typed CRUD. Every write is a method; no raw SQL escapes this class."""

    def __init__(self, db: Database) -> None:
        self.db = db
        self.conn = db.conn

    # -- audit ------------------------------------------------------------- #
    def record_event(self, aggregate_type: str, aggregate_id: str,
                     from_state: Optional[str], to_state: Optional[str],
                     detail: str = "") -> None:
        self.conn.execute(
            "INSERT INTO audit_events(aggregate_type,aggregate_id,from_state,to_state,detail,created_at)"
            " VALUES (?,?,?,?,?,?)",
            (aggregate_type, aggregate_id, from_state, to_state, detail, _iso(now())),
        )

    def audit_trail(self, aggregate_id: str) -> list[sqlite3.Row]:
        return list(self.conn.execute(
            "SELECT * FROM audit_events WHERE aggregate_id=? ORDER BY id", (aggregate_id,)
        ))

    # -- virtual accounts -------------------------------------------------- #
    def add_vaccount(self, v: VirtualAccount) -> None:
        try:
            self.conn.execute(
                "INSERT INTO virtual_accounts(id,invoice_id,exporter_id,provider,currency,status,iban,provider_account_ref,created_at)"
                " VALUES (?,?,?,?,?,?,?,?,?)",
                (v.id, v.invoice_id, v.exporter_id, v.provider, v.currency.value,
                 v.status.value, v.iban, v.provider_account_ref, _iso(v.created_at or now())),
            )
        except sqlite3.IntegrityError as e:
            raise DuplicateError(f"vIBAN already allocated for invoice {v.invoice_id}") from e

    def update_vaccount(self, v: VirtualAccount) -> None:
        self.conn.execute(
            "UPDATE virtual_accounts SET status=?,iban=?,provider_account_ref=? WHERE id=?",
            (v.status.value, v.iban, v.provider_account_ref, v.id),
        )

    def get_vaccount(self, vaccount_id: str) -> Optional[VirtualAccount]:
        r = self.conn.execute("SELECT * FROM virtual_accounts WHERE id=?", (vaccount_id,)).fetchone()
        return self._vaccount(r) if r else None

    def get_vaccount_by_provider_ref(self, ref: str) -> Optional[VirtualAccount]:
        r = self.conn.execute(
            "SELECT * FROM virtual_accounts WHERE provider_account_ref=? OR iban=?", (ref, ref)
        ).fetchone()
        return self._vaccount(r) if r else None

    @staticmethod
    def _vaccount(r: sqlite3.Row) -> VirtualAccount:
        return VirtualAccount(
            id=r["id"], invoice_id=r["invoice_id"], exporter_id=r["exporter_id"],
            provider=r["provider"], currency=Currency(r["currency"]),
            status=VAccountStatus(r["status"]), iban=r["iban"],
            provider_account_ref=r["provider_account_ref"], created_at=_dt(r["created_at"]),
        )

    # -- payment intents --------------------------------------------------- #
    def add_intent(self, p: PaymentIntent) -> None:
        ts = _iso(now())
        self.conn.execute(
            "INSERT INTO payment_intents(id,invoice_id,virtual_account_id,expected_amount,currency,"
            "payout_currency,fee_bps,status,due_date,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (p.id, p.invoice_id, p.virtual_account_id, str(p.expected.amount), p.expected.currency.value,
             p.payout_currency.value, p.fee_bps, p.status.value, _iso(p.due_date), ts, ts),
        )

    def update_intent_status(self, p: PaymentIntent) -> None:
        self.conn.execute(
            "UPDATE payment_intents SET status=?,updated_at=? WHERE id=?",
            (p.status.value, _iso(now()), p.id),
        )

    def get_intent(self, intent_id: str) -> Optional[PaymentIntent]:
        r = self.conn.execute("SELECT * FROM payment_intents WHERE id=?", (intent_id,)).fetchone()
        return self._intent(r) if r else None

    def get_intent_by_vaccount(self, vaccount_id: str) -> Optional[PaymentIntent]:
        r = self.conn.execute(
            "SELECT * FROM payment_intents WHERE virtual_account_id=?", (vaccount_id,)
        ).fetchone()
        return self._intent(r) if r else None

    @staticmethod
    def _intent(r: sqlite3.Row) -> PaymentIntent:
        return PaymentIntent(
            id=r["id"], invoice_id=r["invoice_id"], virtual_account_id=r["virtual_account_id"],
            expected=Money(Decimal(r["expected_amount"]), Currency(r["currency"])),
            payout_currency=Currency(r["payout_currency"]), status=IntentStatus(r["status"]),
            fee_bps=r["fee_bps"], due_date=_dt(r["due_date"]),
            created_at=_dt(r["created_at"]), updated_at=_dt(r["updated_at"]),
        )

    # -- webhook events (idempotency) -------------------------------------- #
    def insert_webhook_event(self, w: WebhookEvent) -> None:
        try:
            self.conn.execute(
                "INSERT INTO webhook_events(id,provider,provider_event_id,virtual_account_ref,amount,"
                "currency,signature_ok,payload,received_at,processed) VALUES (?,?,?,?,?,?,?,?,?,?)",
                (w.id, w.provider, w.provider_event_id, w.virtual_account_ref, str(w.amount.amount),
                 w.amount.currency.value, int(w.signature_ok), w.payload, _iso(w.received_at), int(w.processed)),
            )
        except sqlite3.IntegrityError as e:
            raise DuplicateError(
                f"duplicate webhook {w.provider}:{w.provider_event_id}"
            ) from e

    def mark_webhook_processed(self, event_id: str) -> None:
        self.conn.execute("UPDATE webhook_events SET processed=1 WHERE id=?", (event_id,))

    # -- settlements (anti double-settlement) ------------------------------ #
    def get_settlement(self, intent_id: str, leg: SettlementLeg) -> Optional[Settlement]:
        r = self.conn.execute(
            "SELECT * FROM settlements WHERE payment_intent_id=? AND leg=?", (intent_id, leg.value)
        ).fetchone()
        return self._settlement(r) if r else None

    def add_settlement(self, s: Settlement) -> None:
        try:
            self.conn.execute(
                "INSERT INTO settlements(id,payment_intent_id,leg,status,src_amount,src_currency,"
                "dst_amount,dst_currency,provider_ref,onchain_tx,attempts,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                (s.id, s.payment_intent_id, s.leg.value, s.status.value, str(s.src.amount),
                 s.src.currency.value, str(s.dst.amount), s.dst.currency.value, s.provider_ref,
                 s.onchain_tx, s.attempts, _iso(s.created_at or now())),
            )
        except sqlite3.IntegrityError as e:
            raise DuplicateError(
                f"settlement {s.leg.value} already exists for intent {s.payment_intent_id}"
            ) from e

    def update_settlement(self, s: Settlement) -> None:
        self.conn.execute(
            "UPDATE settlements SET status=?,provider_ref=?,onchain_tx=?,dst_amount=?,attempts=? WHERE id=?",
            (s.status.value, s.provider_ref, s.onchain_tx, str(s.dst.amount), s.attempts, s.id),
        )

    @staticmethod
    def _settlement(r: sqlite3.Row) -> Settlement:
        return Settlement(
            id=r["id"], payment_intent_id=r["payment_intent_id"], leg=SettlementLeg(r["leg"]),
            status=SettlementStatus(r["status"]),
            src=Money(Decimal(r["src_amount"]), Currency(r["src_currency"])),
            dst=Money(Decimal(r["dst_amount"]), Currency(r["dst_currency"])),
            provider_ref=r["provider_ref"], onchain_tx=r["onchain_tx"],
            attempts=r["attempts"], created_at=_dt(r["created_at"]),
        )

    # -- ledger ------------------------------------------------------------ #
    def add_ledger_entries(self, entries: Iterable[LedgerEntry]) -> None:
        ts = _iso(now())
        self.conn.executemany(
            "INSERT INTO ledger_entries(journal_id,account,direction,amount,currency,intent_id,memo,created_at)"
            " VALUES (?,?,?,?,?,?,?,?)",
            [(e.journal_id, e.account.value, e.direction.value, str(e.amount), e.currency.value,
              e.intent_id, e.memo, ts) for e in entries],
        )

    def count_ledger_memo(self, intent_id: str, memo: str) -> int:
        """Number of *journals* (not entries) posted for this intent + memo.

        Each journal has >=2 entries (debit+credit), so we count distinct
        journal_ids — i.e. how many times this business event was booked.
        """
        r = self.conn.execute(
            "SELECT COUNT(DISTINCT journal_id) c FROM ledger_entries WHERE intent_id=? AND memo=?",
            (intent_id, memo),
        ).fetchone()
        return int(r["c"])

    def account_balances(self) -> dict[tuple[str, str], Decimal]:
        """Signed balance per (account, currency): sum(debits) - sum(credits)."""
        balances: dict[tuple[str, str], Decimal] = {}
        for r in self.conn.execute("SELECT account,currency,direction,amount FROM ledger_entries"):
            key = (r["account"], r["currency"])
            amt = Decimal(r["amount"])
            balances[key] = balances.get(key, Decimal(0)) + (amt if r["direction"] == "DEBIT" else -amt)
        return balances

    # -- outbox ------------------------------------------------------------ #
    def enqueue_outbox(self, o: OutboxRecord) -> bool:
        """Insert an outbox row. Returns False if dedupe_key already exists."""
        ts = _iso(now())
        try:
            self.conn.execute(
                "INSERT INTO outbox(id,intent_id,action,dedupe_key,status,payload,attempts,last_error,created_at,updated_at)"
                " VALUES (?,?,?,?,?,?,?,?,?,?)",
                (o.id, o.intent_id, o.action.value, o.dedupe_key, o.status.value, o.payload,
                 o.attempts, o.last_error, ts, ts),
            )
            return True
        except sqlite3.IntegrityError:
            return False  # already enqueued -> idempotent

    def get_pending_outbox(self) -> list[OutboxRecord]:
        rows = self.conn.execute(
            "SELECT * FROM outbox WHERE status=? ORDER BY created_at", (OutboxStatus.PENDING.value,)
        ).fetchall()
        return [self._outbox(r) for r in rows]

    def update_outbox(self, o: OutboxRecord) -> None:
        self.conn.execute(
            "UPDATE outbox SET status=?,attempts=?,last_error=?,updated_at=? WHERE id=?",
            (o.status.value, o.attempts, o.last_error, _iso(now()), o.id),
        )

    @staticmethod
    def _outbox(r: sqlite3.Row) -> OutboxRecord:
        return OutboxRecord(
            id=r["id"], intent_id=r["intent_id"], action=OutboxAction(r["action"]),
            dedupe_key=r["dedupe_key"], status=OutboxStatus(r["status"]), payload=r["payload"],
            attempts=r["attempts"], last_error=r["last_error"],
        )
