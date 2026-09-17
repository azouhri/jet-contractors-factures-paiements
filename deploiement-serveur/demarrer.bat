@echo off
setlocal
cd /d "%~dp0"
echo Demarrage de l'application (les donnees sont conservees)...
docker info >nul 2>&1
if errorlevel 1 (
    echo [ERREUR] Docker n'est pas demarre. Lancez Docker Desktop puis relancez ce script.
    pause
    exit /b 1
)
docker compose up -d
if errorlevel 1 (
    echo [ERREUR] Le demarrage a echoue. Lancer journaux.bat
    pause
    exit /b 1
)
echo Attente du backend...
set /a tries=0
:wait
set /a tries+=1
docker inspect --format "{{.State.Health.Status}}" jetcontractors-backend 2>nul | findstr /c:"healthy" >nul
if not errorlevel 1 goto ready
if %tries% geq 40 goto notready
timeout /t 5 /nobreak >nul
goto wait
:notready
echo [ATTENTION] Le backend n'est pas pret apres 200 s. Lancer etat.bat puis journaux.bat.
pause
exit /b 1
:ready
docker compose ps
echo [OK] Application demarree : http://127.0.0.1/  (ou http://ADRESSE_IP_DU_SERVEUR/)
pause
