@echo off
cd /d "%~dp0"
echo Etat des services de l'application
echo ----------------------------------------
docker compose ps
echo.
for %%C in (jetcontractors-backend jetcontractors-frontend jetcontractors-nginx jetcontractors-db jetcontractors-scheduler) do docker inspect --format "%%C : {{.State.Status}} {{if .State.Health}}({{.State.Health.Status}}){{end}}" %%C 2>nul
echo.
pause
