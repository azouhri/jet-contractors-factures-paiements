"""
Payments made before go-live were taken over from Hypersoft as payment lines with neither
batch nor advance: the invoice screen showed an amount with no date or reference. They become
manual payment records, which carry a date, a reference and a note and are counted in the
remaining amount (Invoice.recompute_remaining).
"""

from django.db import migrations

NOTE = ("Montant déjà réglé avant la mise en service de l'application "
        "(repris du solde fournisseur Hypersoft).")


def forwards(apps, schema_editor):
    PaymentLine = apps.get_model("invoicing", "PaymentLine")
    PaymentRecord = apps.get_model("invoicing", "PaymentRecord")
    lines = PaymentLine.objects.filter(batch__isnull=True, advance__isnull=True).select_related("invoice")
    for line in lines:
        invoice = line.invoice
        posted = invoice.liability_posted_at or invoice.created_at
        PaymentRecord.objects.create(
            invoice=invoice,
            payment_date=posted.date(),
            payment_method="other",
            reference_number="REPRISE-HYPERSOFT",
            amount=line.amount_applied,
            notes=NOTE,
            created_by_id=invoice.liability_posted_by_id or invoice.created_by_id,
        )
        line.delete()


def backwards(apps, schema_editor):
    PaymentLine = apps.get_model("invoicing", "PaymentLine")
    PaymentRecord = apps.get_model("invoicing", "PaymentRecord")
    for record in PaymentRecord.objects.filter(reference_number="REPRISE-HYPERSOFT").select_related("invoice"):
        PaymentLine.objects.create(batch=None, advance=None, invoice=record.invoice,
                                   amount_applied=record.amount, inv_fx_rate=record.invoice.fx_rate)
        record.delete()


class Migration(migrations.Migration):

    dependencies = [
        ("invoicing", "0005_paymentline_batch_nullable"),
    ]

    operations = [
        migrations.RunPython(forwards, backwards),
    ]
