@echo off
setlocal
cd /d "%~dp0"
echo ============================================================
echo  JetControl - Import du plan comptable et des fournisseurs Hypersoft
echo ============================================================
echo.
echo Prerequis : copier le dossier comptable Hypersoft (ex. CRJETC-25, contenant CG.FIC, TI.FIC, MV.FIC...)
echo dans le sous-dossier  hypersoft_dossier\  de ce repertoire. Hypersoft n'est jamais modifie (lecture seule).
echo.
if not exist "hypersoft_dossier" mkdir hypersoft_dossier
echo Dossiers disponibles :
dir /b /ad hypersoft_dossier 2>nul
echo.
set /p DOSSIER=Nom du dossier comptable (ex. CRJETC-25) :
if "%DOSSIER%"=="" exit /b 0
if not exist "hypersoft_dossier\%DOSSIER%\CG.FIC" (
    if not exist "hypersoft_dossier\%DOSSIER%\cg.fic" (
        echo [ERREUR] hypersoft_dossier\%DOSSIER%\CG.FIC introuvable.
        pause
        exit /b 1
    )
)
if not exist "hypersoft_extract" mkdir hypersoft_extract

echo.
echo [1/3] Extraction complete en CSV (journaux, comptes, tiers, ecritures, soldes fournisseurs)
echo       vers hypersoft_extract\%DOSSIER%\ ...
docker compose exec backend python manage.py hypersoft_extract --source "/hypersoft/%DOSSIER%" --out "/app/hypersoft_extract/%DOSSIER%"
if errorlevel 1 goto err

echo.
echo [2/3] Simulation de l'import (aucune ecriture) ...
docker compose exec backend python manage.py hypersoft_import_referentiels --source "/hypersoft/%DOSSIER%" --dry-run --report "/app/hypersoft_extract/%DOSSIER%_simulation.csv"
if errorlevel 1 goto err
echo       Detail : hypersoft_extract\%DOSSIER%_simulation.csv
echo.
set /p go=[3/3] Importer reellement dans JetControl ? (o/n) :
if /i not "%go%"=="o" exit /b 0
docker compose exec backend python manage.py hypersoft_import_referentiels --source "/hypersoft/%DOSSIER%" --report "/app/hypersoft_extract/%DOSSIER%_import.csv"
if errorlevel 1 goto err
echo.
echo [OK] Import termine. Rapport : hypersoft_extract\%DOSSIER%_import.csv
echo      Verifier dans JetControl : Parametres > Comptes GL et Parametres > Fournisseurs
echo      (completer devise, coordonnees bancaires et contacts des fournisseurs utilises).
pause
exit /b 0
:err
echo [ERREUR] La commande a echoue (services demarres ? dossier complet ?). Voir journaux.bat
pause
exit /b 1
