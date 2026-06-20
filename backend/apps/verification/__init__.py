"""
Invoice-verification & anti-double-financing service — the gate every invoice
passes before any advance.

Import the entry points from their modules (kept out of this package __init__ so
nothing pulls in Django models before the app registry is ready)::

    from apps.verification.verifier import verify_invoice, InvoiceInput, register_financing
    from apps.verification.adapters import CfdiRef, PaymentMethod
    from apps.verification.repoll import repoll_invoice
"""
