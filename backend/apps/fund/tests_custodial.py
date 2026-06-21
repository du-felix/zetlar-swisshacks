from django.test import TestCase

from apps.invoices.management.commands import seed_demo


class SeedCustodianTest(TestCase):
    def test_custodian_is_a_demo_label(self):
        # The custodian wallet must be tracked so `seed_demo --reset` clears it.
        self.assertIn("custodian", seed_demo.DEMO_LABELS)
