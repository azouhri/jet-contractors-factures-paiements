from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from invoicing.models import Currency


class CurrencyApiTests(TestCase):

    @classmethod
    def setUpTestData(cls):
        call_command("seed_users", verbosity=0)
        call_command("seed_data", verbosity=0)

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(get_user_model().objects.get(email="admin@jet-contractors.bj"))

    def post(self, **body):
        data = {"name": "Devise", "symbol": "X", "decimal_places": 2, "active": True, **body}
        return self.client.post("/api/invoicing/currencies/", data, format="json")

    def test_new_currency_code_is_uppercased_and_long_symbol_accepted(self):
        response = self.post(code="cad", name="Dollar canadien", symbol="CAD $")
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(Currency.objects.get(code="CAD").symbol, "CAD $")

    def test_existing_currency_gets_a_clear_message(self):
        response = self.post(code="eur")
        self.assertEqual(response.status_code, 400)
        self.assertIn("existe deja", response.json()["code"][0])

    def test_invalid_code(self):
        self.assertEqual(self.post(code="E1R").status_code, 400)

    def test_update_keeps_code_and_used_currency_cannot_be_deleted(self):
        response = self.client.patch("/api/invoicing/currencies/USD/", {"code": "USD", "symbol": "US $"}, format="json")
        self.assertEqual(response.status_code, 200, response.content)
        response = self.client.delete("/api/invoicing/currencies/XOF/")
        self.assertEqual(response.status_code, 400)
        self.assertIn("desactiver", response.json()["error"])
