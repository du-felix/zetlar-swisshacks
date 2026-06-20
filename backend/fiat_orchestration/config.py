"""Configuration for the fiat-orchestration framework.

NO REAL CREDENTIALS LIVE HERE. Everything is read from the environment with an
empty default and a TODO pointing at where the real value comes from. The stub
providers fall back to a deterministic local HMAC secret *only* so the runnable
simulation can exercise signature verification offline.
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from decimal import Decimal


@dataclass(frozen=True)
class ProviderConfig:
    name: str
    api_base: str            # TODO: real partner base URL (sandbox first)
    api_key: str             # TODO: from secrets manager, never committed
    webhook_secret: str      # TODO: per-partner webhook signing secret
    webhook_sig_header: str  # provider-specific header carrying the signature


def _env(key: str, default: str = "") -> str:
    return os.environ.get(key, default)


# A local-only secret so the offline simulation can sign + verify webhooks.
# In production this is NEVER used — the partner's real secret comes from env.
_LOCAL_DEV_SECRET = "local-dev-hmac-secret-not-for-production"


# --- AMINA-style licensed bank ------------------------------------------------
# TODO(AMINA): replace api_base with the AMINA sandbox host once we have access;
# api_key + webhook_secret come from the AMINA onboarding pack via our secrets
# manager. Confirm the exact signature header name with their integration team.
AMINA = ProviderConfig(
    name="amina",
    api_base=_env("AMINA_API_BASE", ""),                    # TODO
    api_key=_env("AMINA_API_KEY", ""),                      # TODO
    webhook_secret=_env("AMINA_WEBHOOK_SECRET", _LOCAL_DEV_SECRET),
    webhook_sig_header="X-AMINA-Signature",                 # TODO: verify name
)

# --- BaaS-style EMI (BVNK / Bridge / Conduit pattern) -------------------------
# TODO(BAAS): pick the concrete provider; base URL + keys from their dashboard.
# Most BaaS providers sign webhooks with an HMAC over the raw body in a header
# like `X-Webhook-Signature` or `Bridge-Signature` — confirm per provider.
BAAS = ProviderConfig(
    name="baas",
    api_base=_env("BAAS_API_BASE", ""),                     # TODO
    api_key=_env("BAAS_API_KEY", ""),                       # TODO
    webhook_secret=_env("BAAS_WEBHOOK_SECRET", _LOCAL_DEV_SECRET),
    webhook_sig_header="X-Webhook-Signature",               # TODO: verify name
)


@dataclass(frozen=True)
class OrchestrationConfig:
    # Reconciliation tolerance: absolute (in the invoice currency) OR relative.
    recon_abs_tolerance: Decimal = Decimal("0.01")
    recon_rel_tolerance: Decimal = Decimal("0.001")        # 0.1%
    # Retry budget for on-chain / FX actions in the outbox.
    max_outbox_attempts: int = 4
    # Stub FX rate RLUSD -> MXNB (≈ USD/MXN). TODO: live rate from partner quote
    # endpoint; in production we lock a quote and record the spread as fee.
    rlusd_mxnb_rate: Decimal = Decimal("17.10")


DEFAULT = OrchestrationConfig()
