"""External + internal adapters behind stable interfaces (see ``base``)."""
from .base import (
    CfdiRef,
    DoubleFinanceError,
    PaymentAdapter,
    PaymentMethod,
    PaymentState,
    RegistryAdapter,
    RegistryRecord,
    RugAdapter,
    RugResult,
    SatAdapter,
    SatStatus,
)
from .payment import StubPaymentAdapter
from .registry import DjangoRegistryAdapter, InMemoryRegistryAdapter
from .rug import LiveRugAdapter, StubRugAdapter
from .sat import LiveSatAdapter, StubSatAdapter

__all__ = [
    "CfdiRef",
    "DoubleFinanceError",
    "PaymentAdapter",
    "PaymentMethod",
    "PaymentState",
    "RegistryAdapter",
    "RegistryRecord",
    "RugAdapter",
    "RugResult",
    "SatAdapter",
    "SatStatus",
    "StubPaymentAdapter",
    "DjangoRegistryAdapter",
    "InMemoryRegistryAdapter",
    "LiveRugAdapter",
    "StubRugAdapter",
    "LiveSatAdapter",
    "StubSatAdapter",
]
