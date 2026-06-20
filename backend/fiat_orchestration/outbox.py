"""Outbox pattern: durable, idempotent dispatch of side effects.

On a state change we write an outbox row (UNIQUE dedupe_key) in the same DB
transaction. A separate pass picks up PENDING rows and runs the handler exactly
once on success; on failure it retries up to `max_attempts`, then parks the row
FAILED for manual review. Handlers MUST be idempotent — the settlements UNIQUE
constraint is the hard backstop against a double on-chain action.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

from .config import OrchestrationConfig
from .db import Repository, new_id
from .domain import (
    OutboxAction,
    OutboxRecord,
    OutboxStatus,
    assert_transition,
)

Handler = Callable[[OutboxRecord], None]


@dataclass
class OutboxReport:
    dispatched: int = 0
    done: int = 0
    retried: int = 0
    failed: int = 0


class OutboxProcessor:
    def __init__(self, repo: Repository, config: OrchestrationConfig) -> None:
        self.repo = repo
        self.config = config

    def enqueue(self, intent_id: str, action: OutboxAction, dedupe_key: str,
                payload: str = "{}") -> bool:
        record = OutboxRecord(
            id=new_id("obx"), intent_id=intent_id, action=action,
            dedupe_key=dedupe_key, status=OutboxStatus.PENDING, payload=payload,
        )
        return self.repo.enqueue_outbox(record)

    def process(self, handlers: dict[OutboxAction, Handler]) -> OutboxReport:
        report = OutboxReport()
        for record in self.repo.get_pending_outbox():
            handler = handlers.get(record.action)
            if handler is None:
                continue
            # Mark in-progress and commit, so this is durable independently of
            # the handler's own transaction.
            assert_transition(record.status, OutboxStatus.DISPATCHED)
            record.status = OutboxStatus.DISPATCHED
            self.repo.update_outbox(record)
            self.repo.conn.commit()
            report.dispatched += 1
            try:
                handler(record)            # handler commits its own work transactionally
            except Exception as exc:  # noqa: BLE001 - we record and decide retry
                record.attempts += 1
                record.last_error = f"{type(exc).__name__}: {exc}"
                assert_transition(record.status, OutboxStatus.FAILED)
                record.status = OutboxStatus.FAILED
                if record.attempts < self.config.max_outbox_attempts:
                    assert_transition(record.status, OutboxStatus.PENDING)
                    record.status = OutboxStatus.PENDING   # eligible for retry
                    report.retried += 1
                else:
                    report.failed += 1
                self.repo.update_outbox(record)
                self.repo.conn.commit()
                continue
            assert_transition(record.status, OutboxStatus.DONE)
            record.status = OutboxStatus.DONE
            self.repo.update_outbox(record)
            self.repo.conn.commit()
            report.done += 1
        return report

    def drain(self, handlers: dict[OutboxAction, Handler], max_rounds: int = 10) -> OutboxReport:
        """Run process() repeatedly until no progress (handles retries)."""
        total = OutboxReport()
        for _ in range(max_rounds):
            r = self.process(handlers)
            total.dispatched += r.dispatched
            total.done += r.done
            total.retried += r.retried
            total.failed += r.failed
            if r.dispatched == 0:
                break
        return total
