@echo off
cd /d "%~dp0"
echo Genere l'e-mail quotidien du DAF dans des fichiers, SANS l'envoyer.
docker compose exec backend python manage.py control_email_scheduler status
docker compose exec backend python manage.py send_daily_summary_email --test
docker compose exec backend cat test_email.md
echo.
echo Pour un envoi reel vers une adresse de test :
echo   docker compose exec backend python manage.py send_daily_summary_email --email adresse@exemple.com --force
pause
