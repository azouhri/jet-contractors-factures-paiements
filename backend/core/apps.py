from django.apps import AppConfig
import os
import threading
import sys
import logging

logger = logging.getLogger(__name__)


class CoreConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'core'

    def ready(self):
        """
        Start the daily-summary email scheduler thread, but only in exactly one process.

        - `manage.py runserver`: started in the main (reloaded) process only.
        - gunicorn / other servers: NOT started here, because every worker would send the
          email. Run `python manage.py run_email_scheduler` as a separate service, or set
          DAILY_EMAIL_AUTOSTART=1 on a single process.
        - management commands (migrate, test, ...): never started.
        """
        from django.conf import settings

        argv = sys.argv
        is_runserver = len(argv) > 1 and argv[1] == 'runserver'
        if is_runserver:
            should_start = os.environ.get('RUN_MAIN') == 'true'
        elif len(argv) > 1 and argv[0].endswith('manage.py'):
            should_start = False  # any other management command
        else:
            should_start = getattr(settings, 'DAILY_EMAIL_AUTOSTART', False)

        if not should_start:
            return
        try:
            from .scheduler import start_email_scheduler
            threading.Thread(target=start_email_scheduler, daemon=True, name="email-scheduler").start()
            logger.info("Email scheduler started successfully")
        except Exception as e:
            logger.error(f"Failed to start email scheduler: {e}", exc_info=True)
