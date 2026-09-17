@echo off
setlocal
cd /d "%~dp0"
echo Fichiers de sauvegarde disponibles :
dir /b backups\*.dump 2>nul
echo.
set /p f=Nom du fichier a restaurer (dans backups\) : 
if "%f%"=="" exit /b 0
if not exist "backups\%f%" (
    echo [ERREUR] backups\%f% introuvable.
    pause
    exit /b 1
)
echo ATTENTION : la base actuelle sera REMPLACEE par le contenu de %f%.
set /p go=Continuer ? (o/n) : 
if /i not "%go%"=="o" exit /b 0
docker compose stop backend scheduler frontend
docker exec -i jetcontractors-db pg_restore -U postgres -d jetcontractors --clean --if-exists < "backups\%f%"
docker compose start backend scheduler frontend
echo [OK] Restauration terminee.
pause
