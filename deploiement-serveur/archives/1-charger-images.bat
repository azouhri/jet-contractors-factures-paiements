@echo off
setlocal
cd /d "%~dp0"
echo ============================================================
echo  JetControl - 1/3 Chargement des images Docker
echo ============================================================
echo.
docker info >nul 2>&1
if errorlevel 1 (
    echo [ERREUR] Docker n'est pas demarre. Lancez Docker Desktop puis relancez ce script.
    pause
    exit /b 1
)
for %%F in (images\postgres-15.tar images\nginx-alpine.tar images\jetcontrol-backend.tar images\jetcontrol-frontend.tar) do (
    if not exist "%%F" (
        echo [ERREUR] Fichier manquant : %%F
        pause
        exit /b 1
    )
)
echo [1/4] postgres:15 ...
docker load -i images\postgres-15.tar || goto :err
echo [2/4] nginx:alpine ...
docker load -i images\nginx-alpine.tar || goto :err
echo [3/4] jetcontrol-backend (environ 460 Mo, quelques minutes) ...
docker load -i images\jetcontrol-backend.tar || goto :err
echo [4/4] jetcontrol-frontend ...
docker load -i images\jetcontrol-frontend.tar || goto :err
echo.
echo [OK] Images chargees :
docker images --format "  {{.Repository}}:{{.Tag}}  {{.Size}}" | findstr /i "jetcontrol postgres nginx"
echo.
echo Etape suivante : 2-demarrer.bat
pause
exit /b 0
:err
echo [ERREUR] Le chargement a echoue. Verifiez l'espace disque et relancez.
pause
exit /b 1
