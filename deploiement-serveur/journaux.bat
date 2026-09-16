@echo off
cd /d "%~dp0"
echo Journaux JetControl (Ctrl+C pour quitter)
docker compose logs -f --tail 200
