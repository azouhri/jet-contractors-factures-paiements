@echo off
cd /d "%~dp0"
echo Journaux de l'application (Ctrl+C pour quitter)
docker compose logs -f --tail 200
