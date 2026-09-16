"""
Django-integrated email scheduler that automatically sends daily summary emails at 18:00.
This scheduler runs in a background thread and uses Django's settings directly.
"""

import os
import sys
import time
import logging
import datetime
from datetime import timedelta
import subprocess
from django.conf import settings
from django.core.management import call_command

logger = logging.getLogger(__name__)

def send_daily_summary():
    """Run the management command to send the daily summary email directly"""
    try:
        logger.info("Running daily summary email command...")
        # Use Django's call_command instead of subprocess for better integration
        call_command('send_daily_summary_email')
        logger.info("Daily summary email command executed")
        return True
    except Exception as e:
        logger.error(f"Failed to send daily summary email: {e}", exc_info=True)
        return False

def seconds_until_next_run(target_hour=18, target_minute=0):
    """Calculate seconds until the next run time (default: 18:00)"""
    now = datetime.datetime.now()
    target = now.replace(hour=target_hour, minute=target_minute, second=0, microsecond=0)
    
    # If target time is already past for today, schedule for tomorrow
    if now >= target:
        target = target + timedelta(days=1)
    
    return (target - now).total_seconds()

def email_scheduler_loop():
    """Main scheduling loop - runs in a background thread"""
    logger.info("Daily summary email scheduler started")
    
    # Get values from Django settings with .env fallbacks
    email_recipient = getattr(settings, 'EMAIL_RECEPIENT', 'm.bozari@jet-contractors.bj')
    email_sender = getattr(settings, 'EMAIL_SENDER', 'jetcontractors.bj@gmail.com')
    
    # Get scheduled time from settings
    email_hour = getattr(settings, 'DAILY_EMAIL_HOUR', 18)
    email_minute = getattr(settings, 'DAILY_EMAIL_MINUTE', 0)
    
    logger.info(f"Email will be sent from {email_sender} to {email_recipient}")
    logger.info(f"Email is scheduled to run daily at {email_hour:02d}:{email_minute:02d}")
    if not getattr(settings, 'DAILY_EMAIL_ENABLED', True):
        logger.warning("DAILY_EMAIL_ENABLED is false: the scheduler will not send any email")
    
    while True:
        try:
            # Calculate time until next scheduled run
            sleep_seconds = seconds_until_next_run(email_hour, email_minute)
            target_time = datetime.datetime.now() + timedelta(seconds=sleep_seconds)
            
            logger.info(f"Next email scheduled for: {target_time.strftime('%Y-%m-%d %H:%M:%S')}")
            logger.info(f"Sleeping for {sleep_seconds:.0f} seconds ({sleep_seconds/3600:.1f} hours)")
            
            # Sleep until the target time
            time.sleep(sleep_seconds)
            
            # Run the command at the target time (unless disabled by DAILY_EMAIL_ENABLED=0)
            if not getattr(settings, 'DAILY_EMAIL_ENABLED', True):
                logger.info("DAILY_EMAIL_ENABLED is false: daily summary email skipped")
                time.sleep(60)
                continue
            success = send_daily_summary()
            if success:
                logger.info("Daily summary email sent successfully")
            else:
                logger.error("Failed to send daily summary email")
            
            # Sleep for a minute before starting the next cycle
            # This prevents rapid-fire executions if there are issues
            time.sleep(60)
        except Exception as e:
            logger.error(f"Error in email scheduler: {e}", exc_info=True)
            # Sleep a bit before restarting the loop to avoid CPU spikes in case of errors
            time.sleep(60)

def start_email_scheduler():
    """Start the email scheduler - this is called from the AppConfig"""
    try:
        email_scheduler_loop()
    except Exception as e:
        logger.critical(f"Email scheduler crashed: {e}", exc_info=True) 