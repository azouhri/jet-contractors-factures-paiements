from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import uuid


class Migration(migrations.Migration):

    dependencies = [
        ("invoicing", "0006_reprise_paiements_en_reglements"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="HypersoftSync",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("kind", models.CharField(choices=[("analyse", "Analysis"), ("import", "Import")], max_length=10, verbose_name="Kind")),
                ("status", models.CharField(choices=[("running", "Running"), ("done", "Done"), ("failed", "Failed")], default="running", max_length=10, verbose_name="Status")),
                ("source_path", models.CharField(max_length=500, verbose_name="Source Path")),
                ("folder", models.CharField(blank=True, default="", max_length=255, verbose_name="Folder")),
                ("folder_signature", models.TextField(blank=True, default="", verbose_name="Folder Signature")),
                ("step", models.CharField(blank=True, default="", max_length=200, verbose_name="Current Step")),
                ("message", models.TextField(blank=True, default="", verbose_name="Message")),
                ("summary", models.JSONField(blank=True, default=dict, verbose_name="Summary")),
                ("report_file", models.CharField(blank=True, default="", max_length=500, verbose_name="Report File")),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="Created At")),
                ("finished_at", models.DateTimeField(blank=True, null=True, verbose_name="Finished At")),
                ("analysis", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="imports", to="invoicing.hypersoftsync", verbose_name="Analysis")),
                ("created_by", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to=settings.AUTH_USER_MODEL, verbose_name="Created By")),
            ],
            options={
                "verbose_name": "Hypersoft Synchronisation",
                "verbose_name_plural": "Hypersoft Synchronisations",
                "ordering": ["-created_at"],
            },
        ),
    ]
