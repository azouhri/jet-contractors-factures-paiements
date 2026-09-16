@echo off
echo Starting daily summary email scheduler...
echo.
echo This will run the daily summary email task at 18:00 every day.
echo Press Ctrl+C to stop the scheduler.
echo.
python schedule_daily_email.py
pause 