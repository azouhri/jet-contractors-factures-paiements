import subprocess
import logging
from celery import shared_task

logger = logging.getLogger(__name__)

@shared_task
def send_daily_summary_email():
    """
    Send the daily summary email to the CFO at 18:00.
    This task calls the Django management command to avoid duplicating code.
    """
    try:
        # Call the management command to send the email
        subprocess.run(
            ["python", "manage.py", "send_daily_summary_email"], 
            check=True,
        )
        logger.info("Daily summary email task executed successfully")
        return True
    except subprocess.CalledProcessError as e:
        logger.error(f"Failed to send daily summary email: {e}")
        return False
    except Exception as e:
        logger.error(f"Unexpected error in daily summary email task: {e}", exc_info=True)
        return False 