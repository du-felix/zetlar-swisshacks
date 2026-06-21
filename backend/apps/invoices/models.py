import os
import re
from decimal import Decimal

from django.db import models


class Invoice(models.Model):
    """
    Off-chain business state — the 'what' and 'who'. The XRP Ledger records the
    money movements (advance, FX, repayment), referenced here by tx hash + ids.

    Core idea: rich business data lives in Postgres, XRPL is the settlement +
    capital rail. See docs/01-architecture.md.

    Lifecycle: DRAFT → (finance) → FINANCED → (settle) → SETTLED. Financing
    originates an XLS-66 loan from the lender vault; the principal is advanced to
    the exporter, optionally converted USD→MXN through the AMM at payout.
    """

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        FINANCED = "financed", "Financed"
        SETTLED = "settled", "Settled"
        DEFAULTED = "defaulted", "Defaulted"
        CANCELLED = "cancelled", "Cancelled"

    class Currency(models.TextChoices):
        USD = "USD", "US Dollar (RLUSD)"
        MXN = "MXN", "Mexican Peso"

    reference = models.CharField(max_length=64, unique=True)
    # Debtor = the US buyer/importer; creditor = the Mexican exporter.
    debtor_name = models.CharField(max_length=200)
    debtor_country = models.CharField(max_length=2, default="US")
    creditor_name = models.CharField(max_length=200)
    creditor_country = models.CharField(max_length=2, default="MX")
    amount = models.DecimalField(max_digits=20, decimal_places=2)  # face value, in `currency`
    currency = models.CharField(max_length=20, default="USD")      # invoice is denominated in USD

    # CFDI fiscal identifiers (Mexico). When present, the risk engine validates the
    # receivable against SAT's public service (vigente/cancelled/EFOS). See apps/risk.
    cfdi_uuid = models.CharField(max_length=36, blank=True)
    issuer_rfc = models.CharField(max_length=13, blank=True)   # emisor (seller)
    receiver_rfc = models.CharField(max_length=13, blank=True)  # receptor (buyer)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    due_date = models.DateField(null=True, blank=True)

    # Exporter (creditor) payout wallet on XRPL — where the advance lands.
    creditor_address = models.CharField(max_length=64, blank=True)
    # Fraction of face value advanced now (0.95 = front 95%, keep 5% as fee/discount).
    advance_rate = models.DecimalField(max_digits=5, decimal_places=4, default=Decimal("0.95"))
    # Which currency the exporter wants to be paid in (USD direct, or MXN via on-chain FX).
    payout_currency = models.CharField(max_length=8, choices=Currency.choices, default=Currency.USD)

    # --- set when financed ---
    financed_amount = models.DecimalField(  # USD principal advanced (the loan principal)
        max_digits=20, decimal_places=2, null=True, blank=True
    )
    payout_amount = models.DecimalField(  # amount actually delivered, in payout_currency
        max_digits=20, decimal_places=2, null=True, blank=True
    )
    fx_rate = models.DecimalField(  # MXN per USD applied (null when paid in USD)
        max_digits=12, decimal_places=6, null=True, blank=True
    )
    loan_id = models.CharField(max_length=80, blank=True)        # XLS-66 loan object id
    financing_tx_hash = models.CharField(max_length=80, blank=True)  # loan origination tx
    fx_tx_hash = models.CharField(max_length=80, blank=True)         # USD→MXN conversion tx
    # XLS-33 MPToken issuance id representing the tokenized receivable (the "paper").
    receivable_mpt_id = models.CharField(max_length=80, blank=True)
    receivable_mint_tx_hash = models.CharField(max_length=80, blank=True)
    # "agent" when an autonomous agent originated the advance, "manual" otherwise.
    financed_by = models.CharField(max_length=16, blank=True)

    # Concurrency claim: set while an on-chain finance/settle is in flight so two
    # concurrent callers (e.g. an agent tick overlapping a manual click) can't both
    # originate/settle the same invoice. Claimed and released via atomic UPDATEs in
    # apps.invoices.financing. Not part of the user-facing lifecycle.
    is_processing = models.BooleanField(default=False)

    # --- on-chain credit memory (encrypted attestations; see apps.xrpl_gateway) ---
    # The invoice itself, anchored on the ledger: a public integrity hash + an
    # encrypted copy only Float can read. Kills double-pledging on a shared ledger.
    attestation_tx_hash = models.CharField(max_length=80, blank=True)
    attestation_hash = models.CharField(max_length=80, blank=True)  # sha256 commitment
    # The financing contract, offered to the US buyer as an on-chain credential…
    contract_tx_hash = models.CharField(max_length=80, blank=True)
    contract_hash = models.CharField(max_length=80, blank=True)
    # …and the buyer's on-chain ACCEPTANCE of it (CredentialAccept).
    contract_accepted = models.BooleanField(default=False)
    contract_accept_tx_hash = models.CharField(max_length=80, blank=True)

    # --- set when settled (buyer repayment at maturity) ---
    settlement_tx_hash = models.CharField(max_length=80, blank=True)
    # --- set when a financed invoice defaults (XLS-66 LoanManage) ---
    default_tx_hash = models.CharField(max_length=80, blank=True)

    # --- Fractional share collateral (XLS-33 MPT in Escrow) ---
    # The receivable is minted into `total_shares` shares; the exporter escrows
    # `pledged_shares` to the pool as collateral and keeps `retained_shares` as its
    # retained interest. The escrow is referenced by (escrow_owner, escrow_sequence)
    # and unlocked by the fulfillment (kept server-side, never serialized).
    class Collateral(models.TextChoices):
        NONE = "none", "Not tokenized"
        PLEDGED = "pledged", "Pledged (in escrow)"
        RELEASED = "released", "Released to exporter (repaid)"
        CLAIMED = "claimed", "Claimed by pool (defaulted)"

    token_issuance_id = models.CharField(max_length=80, blank=True)   # per-invoice share MPT id
    total_shares = models.IntegerField(default=0)
    pledged_shares = models.IntegerField(default=0)      # escrowed to the pool as collateral
    retained_shares = models.IntegerField(default=0)     # kept by the exporter (skin in the game)
    escrow_owner_address = models.CharField(max_length=64, blank=True)
    escrow_sequence = models.IntegerField(null=True, blank=True)
    escrow_condition = models.CharField(max_length=80, blank=True)    # public PREIMAGE-SHA-256 condition
    escrow_fulfillment = models.CharField(max_length=80, blank=True)  # secret — NOT exposed via the API
    collateral_status = models.CharField(max_length=10, choices=Collateral.choices, default=Collateral.NONE)
    tokenize_tx_hash = models.CharField(max_length=80, blank=True)
    pledge_tx_hash = models.CharField(max_length=80, blank=True)
    collateral_tx_hash = models.CharField(max_length=80, blank=True)  # finish (claim) or cancel (release)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    # Audit timestamps: when the advance was originated / when the invoice settled.
    financed_at = models.DateTimeField(null=True, blank=True)
    settled_at = models.DateTimeField(null=True, blank=True)

    def save(self, *args, **kwargs):
        from django.utils import timezone

        if self.status == "financed" and self.financed_at is None:
            self.financed_at = timezone.now()
        if self.status == "settled" and self.settled_at is None:
            self.settled_at = timezone.now()
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.reference} — {self.amount} {self.currency} ({self.status})"


_UNSAFE_SEGMENT_CHARS = re.compile(r"[^A-Za-z0-9._-]")


def _safe_segment(value: str, fallback: str) -> str:
    """One storage-path segment that cannot escape its parent.

    Takes the basename only (drops any directory parts), replaces separators,
    control chars and anything exotic with `_`, and strips leading dots so a
    segment can never become `.`/`..` or a hidden traversal token. Falls back to
    a constant when nothing usable remains. The original value is kept verbatim
    in the model field — only the on-disk key is sanitized.
    """
    raw = str(value or "").replace("\\", "/")
    seg = os.path.basename(raw).strip()
    seg = _UNSAFE_SEGMENT_CHARS.sub("_", seg).lstrip(".")
    return seg or fallback


def kyc_document_path(instance, filename: str) -> str:
    """Object key for an uploaded KYC document: kyc/<subject>/<doc_type>/<file>."""
    subject = _safe_segment(instance.subject, "unknown")
    doc_type = _safe_segment(instance.doc_type, "document")
    name = _safe_segment(filename, "file")
    return f"kyc/{subject}/{doc_type}/{name}"


class KycDocument(models.Model):
    """
    A KYC document uploaded for a Mexican exporter. `subject` is the exporter's
    XRPL wallet address (or a name key when no wallet exists). The blob lives in
    object storage — Supabase Storage in prod, local disk in dev — while Postgres
    holds the metadata + storage key. Bucket is public; served via public URLs.
    """

    subject = models.CharField(max_length=128, db_index=True)
    exporter_name = models.CharField(max_length=200, blank=True)
    doc_type = models.CharField(max_length=64)  # constancia | acta | rep_id | address | bank
    file = models.FileField(upload_to=kyc_document_path)
    original_name = models.CharField(max_length=255, blank=True)
    content_type = models.CharField(max_length=120, blank=True)
    size = models.PositiveIntegerField(default=0)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-uploaded_at"]

    def __str__(self) -> str:
        return f"{self.subject} · {self.doc_type} · {self.original_name}"


class InvoiceConfirmation(models.Model):
    """
    A DocuSign-style two-signer confirmation envelope for one invoice.

    The buyer (US debtor) and the buyer's bank each sign, via token-gated,
    fiat-only endpoints, that the receivable is genuine and will be paid to the
    factor at maturity. When both have signed, the confirmation is CONFIRMED and
    a best-effort XLS-70 Credential is anchored on XRPL. Postgres is the
    authoritative record; the credential is verifiable proof, not a dependency.

    This is the gate apps.invoices.financing.finance_invoice reads before any
    advance is originated.
    """

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        PARTIALLY_SIGNED = "partially_signed", "Partially signed"
        CONFIRMED = "confirmed", "Confirmed"
        DECLINED = "declined", "Declined"
        EXPIRED = "expired", "Expired"

    class Mode(models.TextChoices):
        # The exporter chooses the tier when opening the envelope. Buyer-only is
        # less hassle for the counterparties but advances less; buyer+bank adds
        # the bank's attestation and unlocks a higher advance.
        BUYER_ONLY = "buyer_only", "Buyer only"
        BUYER_AND_BANK = "buyer_and_bank", "Buyer + bank"

    invoice = models.OneToOneField(
        Invoice, on_delete=models.CASCADE, related_name="confirmation"
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    mode = models.CharField(max_length=20, choices=Mode.choices, default=Mode.BUYER_AND_BANK)
    document_hash = models.CharField(max_length=64)  # sha256 hex of the signed document

    buyer_token = models.CharField(max_length=64, unique=True, db_index=True)
    buyer_signer_name = models.CharField(max_length=200, blank=True)
    buyer_signed_at = models.DateTimeField(null=True, blank=True)

    bank_token = models.CharField(max_length=64, unique=True, db_index=True)
    bank_signer_name = models.CharField(max_length=200, blank=True)
    bank_signed_at = models.DateTimeField(null=True, blank=True)

    # Best-effort on-chain anchor (XLS-70 Credential). Never blocks confirmation.
    credential_type = models.CharField(max_length=64)
    credential_tx_hash = models.CharField(max_length=80, blank=True)
    credential_accepted = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    @property
    def both_signed(self) -> bool:
        return bool(self.buyer_signed_at and self.bank_signed_at)

    @property
    def is_complete(self) -> bool:
        """Whether the signatures required *for this mode* are all in."""
        if self.mode == self.Mode.BUYER_ONLY:
            return bool(self.buyer_signed_at)
        return self.both_signed

    @property
    def bank_required(self) -> bool:
        return self.mode == self.Mode.BUYER_AND_BANK

    def __str__(self) -> str:
        return f"Confirmation({self.invoice.reference}: {self.status})"


class Payout(models.Model):
    """
    A withdrawal of the exporter's available balance to their own bank account
    (CLABE, over SPEI). Demo settles instantly ("paid"); a real rail would track
    submitted → paid. Reduces the available balance.
    """

    creditor_name = models.CharField(max_length=200, db_index=True)
    amount = models.DecimalField(max_digits=20, decimal_places=2)
    currency = models.CharField(max_length=8, default="USD")
    clabe = models.CharField(max_length=24, blank=True)
    institution = models.CharField(max_length=120, blank=True)
    status = models.CharField(max_length=20, default="paid")   # demo: instant SPEI
    spei_ref = models.CharField(max_length=40, blank=True)
    value_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def as_dict(self) -> dict:
        return {
            "id": self.id,
            "amount": str(self.amount),
            "currency": self.currency,
            "clabe": self.clabe,
            "institution": self.institution,
            "status": self.status,
            "spei_ref": self.spei_ref,
            "value_date": self.value_date.isoformat() if self.value_date else None,
            "created_at": self.created_at.isoformat(),
        }


class ConfirmationEmail(models.Model):
    """
    Outbox record of a (mock) signing e-mail sent to a confirmation party. The
    e-mail itself is delivered via Django's console backend; this row is the
    audit trail the operator dashboard / admin reads back.
    """

    class Role(models.TextChoices):
        BUYER = "buyer", "Buyer"
        BANK = "bank", "Bank"

    confirmation = models.ForeignKey(
        InvoiceConfirmation, on_delete=models.CASCADE, related_name="emails"
    )
    role = models.CharField(max_length=10, choices=Role.choices)
    to_name = models.CharField(max_length=200)
    to_email = models.EmailField()
    subject = models.CharField(max_length=255)
    body = models.TextField()
    link = models.URLField(max_length=300)
    sent_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-sent_at"]

    def __str__(self) -> str:
        return f"Email({self.role} → {self.to_email})"


class Conversion(models.Model):
    """
    A USD→MXN conversion of the exporter's available balance through the on-chain
    AMM (XLS-30). Moves balance from USD-available into MXN-available at the AMM
    rate (near-mid), beating a bank's ~3% spread.
    """

    creditor_name = models.CharField(max_length=200, db_index=True)
    usd_amount = models.DecimalField(max_digits=20, decimal_places=2)
    mxn_amount = models.DecimalField(max_digits=20, decimal_places=2)
    rate = models.DecimalField(max_digits=12, decimal_places=4)   # MXN per USD applied
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def as_dict(self) -> dict:
        return {
            "id": self.id,
            "usd_amount": str(self.usd_amount),
            "mxn_amount": str(self.mxn_amount),
            "rate": str(self.rate),
            "created_at": self.created_at.isoformat(),
        }
