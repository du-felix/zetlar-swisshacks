from django.db import models


class Connection(models.Model):
    """
    A tenant's link to an external data source (Belvo bank/SAT, a PAC, an
    accounting tool). One row per (tenant, connection card). For Belvo, `link_id`
    is the consented Belvo link; for stub connects it stays blank.
    """

    STATUS_CHOICES = (
        ("disconnected", "disconnected"),
        ("connected", "connected"),
        ("error", "error"),
    )

    tenant_id = models.CharField(max_length=120, db_index=True)
    connector_key = models.CharField(max_length=64)   # "belvo_bank" | "belvo_sat" | "facturama"
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="disconnected")
    link_id = models.CharField(max_length=128, blank=True, default="")
    label = models.CharField(max_length=200, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("tenant_id", "connector_key")
        ordering = ["connector_key"]

    def __str__(self) -> str:  # pragma: no cover
        return f"{self.tenant_id}:{self.connector_key}={self.status}"

    def as_dict(self) -> dict:
        return {
            "connector_key": self.connector_key,
            "status": self.status,
            "link_id": self.link_id,
            "label": self.label,
            "metadata": self.metadata,
            "updated_at": self.updated_at.isoformat(),
        }
