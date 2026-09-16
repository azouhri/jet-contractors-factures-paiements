"""
Run the daily CFO summary email scheduler in the foreground.

Use this as a dedicated process (docker-compose service `scheduler`) so that the email is
sent exactly once per day, regardless of how many gunicorn workers serve the API.
"""

from django.conf import settings
from django.core.management.base import BaseCommand

from core.scheduler import start_email_scheduler


class Command(BaseCommand):
    help = 'Run the daily summary email scheduler (blocking); one instance only'

    def handle(self, *args, **options):
        self.stdout.write(
            f"Daily email scheduler running: every day at "
            f"{settings.DAILY_EMAIL_HOUR:02d}:{settings.DAILY_EMAIL_MINUTE:02d} to {settings.EMAIL_RECEPIENT or '(no recipient set)'}"
        )
        if not getattr(settings, 'DAILY_EMAIL_ENABLED', True):
            self.stdout.write(self.style.WARNING("DAILY_EMAIL_ENABLED=0: scheduler running but no email will be sent"))
        start_email_scheduler()
