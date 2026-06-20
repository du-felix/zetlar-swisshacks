"""zetlar fiat-orchestration framework.

Orchestrates: licensed-partner vIBAN -> buyer fiat -> reconcile -> on-chain
settlement (RLUSD/MXNB) -> exporter payout, with a double-entry mirror ledger.
We never custody fiat or issue IBANs — the licensed partner does. See README.md.
"""
from .config import AMINA, BAAS, DEFAULT
from .db import Database, Repository
from .domain import Currency, Money
from .onchain import StubVaultGateway
from .orchestrator import FiatOrchestrator
from .providers import AminaBankProvider, BaasProvider

__all__ = [
    "AMINA",
    "BAAS",
    "DEFAULT",
    "Database",
    "Repository",
    "Currency",
    "Money",
    "StubVaultGateway",
    "FiatOrchestrator",
    "AminaBankProvider",
    "BaasProvider",
]
