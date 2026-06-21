"""
Single-flight lock on the agent's run_cycle.

Two overlapping ticks (the polling loop + a manual POST /tick/) must not both run,
or each would start from a fresh per-cycle budget and double-spend the cap. The
lock trips before any XRPL work, so these run without a ledger.
"""
from datetime import timedelta
from unittest import mock

from django.test import TestCase
from django.utils import timezone

from . import engine
from .models import AgentPolicy


class SingleFlightTests(TestCase):
    def _policy(self, **over):
        p = AgentPolicy.load()
        p.enabled = over.pop("enabled", True)
        for k, v in over.items():
            setattr(p, k, v)
        p.save()
        return p

    def test_skips_when_a_cycle_is_already_running(self):
        self._policy(tick_running=True, tick_started_at=timezone.now())
        with mock.patch.object(engine, "_run_cycle_inner") as inner:
            out = engine.run_cycle()
        inner.assert_not_called()
        self.assertIn("already running", out["detail"])

    def test_runs_inner_and_releases_lock(self):
        self._policy(tick_running=False)
        with mock.patch.object(engine, "_run_cycle_inner", return_value={"ok": True}) as inner:
            out = engine.run_cycle()
        inner.assert_called_once()
        self.assertEqual(out, {"ok": True})
        self.assertFalse(AgentPolicy.load().tick_running)

    def test_lock_released_even_if_inner_raises(self):
        self._policy(tick_running=False)
        with mock.patch.object(engine, "_run_cycle_inner", side_effect=RuntimeError("boom")):
            with self.assertRaises(RuntimeError):
                engine.run_cycle()
        self.assertFalse(AgentPolicy.load().tick_running)

    def test_disabled_short_circuits_without_locking(self):
        self._policy(enabled=False)
        with mock.patch.object(engine, "_run_cycle_inner") as inner:
            out = engine.run_cycle()
        inner.assert_not_called()
        self.assertFalse(out["enabled"])

    def test_reclaims_a_stale_lock(self):
        self._policy(tick_running=True, tick_started_at=timezone.now() - timedelta(minutes=30))
        with mock.patch.object(engine, "_run_cycle_inner", return_value={"ok": True}) as inner:
            engine.run_cycle()
        inner.assert_called_once()
