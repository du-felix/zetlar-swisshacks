"""
zetlar Integration Marketplace — the origination + distribution layer.

This app is how zetlar *originates cheaply*: instead of asking an exporter to
re-key an invoice into a separate portal, we plug into the accounting / ERP /
CFDI tool where their invoices already live, pull verified CFDI data with
consent, and surface a "get paid today" offer inline.

Strategic framing (the moat): the rail (XRPL) is a commodity; our moat is
**origination + local underwriting**. Every integration is two things at once —
a *distribution channel* (we meet the exporter in their workflow) and a *clean,
pre-verified data feed* (CFDI straight from the source). The lower our cost to
reach a verified invoice, the more of the thin-file segment we can profitably
serve.

Layering — integrations sit UPSTREAM of the existing underwriting stack:

    external tool ──Connector──► CanonicalInvoice ──► apps.verification.verify_invoice
       (Facturama,                (this app's              (real/live/unpledged/open gate)
        Alegra, …)                 canonical model)                │
                                                                   ▼
                                                          apps.risk (underwrite + price)
                                                                   │
                                                                   ▼
                                                       financing offer → XRPL advance

We deliberately REUSE the canonical CFDI value objects already defined in
``apps.verification.adapters`` (``CfdiRef``, ``PaymentMethod``) instead of
minting parallel ones — a connector's job is to *produce* those, not redefine
them.
"""
