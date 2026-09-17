@echo off
cd /d "%~dp0"
echo Arret de l'application (les donnees sont conservees)...
docker compose down
echo [OK] Services arretes. Pour redemarrer : demarrer.bat
pause
