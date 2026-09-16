#!/usr/bin/env python
"""
Simple scheduler for running the daily summary email command at 18:00.
This is a fallback for systems where Celery is not properly configured.

Usage:
    python schedule_daily_email.py
"""

import os
import sys
import time
import logging
import subprocess
import datetime
from datetime import timedelta

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.StreamHandler(),
        logging.FileHandler(os.path.join('logs', 'daily_email_scheduler.log')),
    ]
)
logger = logging.getLogger('daily_email_scheduler')

# Create logs directory if it doesn't exist
os.makedirs('logs', exist_ok=True)

def send_daily_summary():
    """Run the management command to send the daily summary email"""
    try:
        logger.info("Running daily summary email command...")
        result = subprocess.run(
            ["python", "manage.py", "send_daily_summary_email"],
            check=True,
            capture_output=True,
            text=True
        )
        logger.info(f"Command output: {result.stdout}")
        return True
    except subprocess.CalledProcessError as e:
        logger.error(f"Command failed with return code {e.returncode}")
        logger.error(f"Error output: {e.stderr}")
        return False
    except Exception as e:
        logger.error(f"Unexpected error: {e}", exc_info=True)
        return False

def seconds_until_next_run(target_hour=18, target_minute=0):
    """Calculate seconds until the next run time (default: 18:00)"""
    now = datetime.datetime.now()
    target = now.replace(hour=target_hour, minute=target_minute, second=0, microsecond=0)
    
    # If target time is already past for today, schedule for tomorrow
    if now >= target:
        target = target + timedelta(days=1)
    
    return (target - now).total_seconds()

def main_loop():
    """Main scheduling loop"""
    logger.info("Daily summary email scheduler started")
    
    while True:
        # Calculate time until 18:00
        sleep_seconds = seconds_until_next_run()
        target_time = datetime.datetime.now() + timedelta(seconds=sleep_seconds)
        
        logger.info(f"Next email scheduled for: {target_time.strftime('%Y-%m-%d %H:%M:%S')}")
        logger.info(f"Sleeping for {sleep_seconds:.0f} seconds ({sleep_seconds/3600:.1f} hours)")
        
        # Sleep until the target time
        time.sleep(sleep_seconds)
        
        # Run the command at the target time
        success = send_daily_summary()
        if success:
            logger.info("Daily summary email sent successfully")
        else:
            logger.error("Failed to send daily summary email")
        
        # Sleep for a minute before starting the next cycle
        # This prevents rapid-fire executions if there are issues
        time.sleep(60)

if __name__ == "__main__":
    try:
        main_loop()
    except KeyboardInterrupt:
        logger.info("Scheduler stopped by user")
        sys.exit(0)
    except Exception as e:
        logger.critical(f"Unhandled exception: {e}", exc_info=True)
        sys.exit(1) 