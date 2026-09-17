@echo off
setlocal
cd /d "%~dp0"
echo ============================================================
echo  JetControl - 2/3 Demarrage des services
echo ============================================================
echo.
docker info >nul 2>&1
if errorlevel 1 (
    echo [ERREUR] Docker n'est pas demarre. Lancez Docker Desktop puis relancez ce script.
    pause
    exit /b 1
)
if not exist ".env" (
    echo [ERREUR] Fichier .env introuvable dans ce dossier.
    pause
    exit /b 1
)
if not exist "media" mkdir media
if not exist "hypersoft_export" mkdir hypersoft_export
if not exist "hypersoft_dossier" mkdir hypersoft_dossier
if not exist "hypersoft_extract" mkdir hypersoft_extract
if not exist "backups" mkdir backups

echo Demarrage (la premiere fois : migrations de la base, 1 a 2 minutes)...
docker compose up -d
if errorlevel 1 (
    echo [ERREUR] Le demarrage a echoue. Voir les messages ci-dessus ou lancer journaux.bat
    pause
    exit /b 1
)
echo.
echo Attente que le backend soit pret...
set /a tries=0
:wait
set /a tries+=1
docker inspect --format "{{.State.Health.Status}}" backend 2>nul | findstr /c:"healthy" >nul
if not errorlevel 1 goto ready
if %tries% geq 40 goto notready
timeout /t 5 /nobreak >nul
goto wait
:notready
echo [ATTENTION] Le backend n'est pas encore pret apres 200 s. Lancez etat.bat puis journaux.bat.
pause
exit /b 1
:ready
echo.
docker compose ps
echo.
echo [OK] JetControl est demarre : http://127.0.0.1/   (ou http://ADRESSE_IP_DU_SERVEUR/ depuis un autre poste ; eviter "localhost")
echo.
echo Premiere installation : lancez maintenant 3-initialiser-donnees.bat
pause
