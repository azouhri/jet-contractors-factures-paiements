@echo off
cd /d "%~dp0"
echo Arret de JetControl (les donnees sont conservees)...
docker compose down
echo [OK] Services arretes. Pour redemarrer : 2-demarrer.bat
pause
