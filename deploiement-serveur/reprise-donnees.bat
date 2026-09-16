@echo off
setlocal
cd /d "%~dp0"
if not exist hypersoft_extract mkdir hypersoft_extract

:menu
cls
echo ============================================================
echo  JetControl - Reprise des donnees Hypersoft
echo ============================================================
echo  Ordre conseille : 1, 2, 5, 7, 3, puis 4 apres verification par la comptable
echo.
echo   1  Verifier les noms des comptes importes
echo   2  Creer les articles depuis Hypersoft
echo   3  Extraire les factures ouvertes d'Hypersoft vers Excel
echo   4  Importer les factures ouvertes depuis Excel
echo   5  Nettoyer les donnees de demonstration
echo   6  Creer un modele Excel vide pour une saisie manuelle
echo   7  Parametres reels : societe, TVA 18 et 0 pour cent, comptes bancaires
echo   0  Quitter
echo.
set "choix="
set /p choix=Choix :
if "%choix%"=="1" goto comptes
if "%choix%"=="2" goto articles
if "%choix%"=="3" goto extraire
if "%choix%"=="4" goto importer
if "%choix%"=="5" goto nettoyer
if "%choix%"=="6" goto modele
if "%choix%"=="7" goto parametres
if "%choix%"=="0" exit /b 0
goto menu

:comptes
docker compose exec backend python -W ignore manage.py shell -c "from invoicing.models import GLAccount; qs=GLAccount.objects.all(); sans_nom=[a.code for a in qs if a.name.strip()==a.code]; print('Comptes :', qs.count()); print('Comptes sans vrai nom :', len(sans_nom), sans_nom[:8]); [print('  ', a.code, '|', a.name) for a in qs.filter(code__in=['401100','445200','447840','521100','605600'])]"
echo.
echo Si 'Comptes sans vrai nom' est superieur a 0 : relancer importer-hypersoft.bat
echo (la mise a jour du 16/09 corrige la lecture des noms).
goto pause_menu

:articles
call :choisir_dossier
if errorlevel 1 goto pause_menu
docker compose exec backend python -W ignore manage.py hypersoft_articles --source "/hypersoft/%DOSSIER%" --dry-run
echo.
set "ok="
set /p ok=Creer ces articles ? (o/n) :
if /i not "%ok%"=="o" goto menu
docker compose exec backend python -W ignore manage.py hypersoft_articles --source "/hypersoft/%DOSSIER%" --report "/app/hypersoft_extract/articles_%DOSSIER%.csv"
goto pause_menu

:extraire
call :choisir_dossier
if errorlevel 1 goto pause_menu
docker compose exec backend python -W ignore manage.py hypersoft_factures_ouvertes --source "/hypersoft/%DOSSIER%" --out "/app/hypersoft_extract/factures_ouvertes_%DOSSIER%.xlsx"
echo.
echo Fichier : hypersoft_extract\factures_ouvertes_%DOSSIER%.xlsx
echo A faire verifier par la comptable (feuilles Factures et Controle par fournisseur),
echo puis importer avec le choix 4.
goto pause_menu

:importer
echo Fichiers Excel disponibles dans hypersoft_extract :
dir /b hypersoft_extract\*.xlsx 2>nul
echo.
set "FICHIER="
set /p FICHIER=Nom du fichier :
if "%FICHIER%"=="" goto menu
if not exist "hypersoft_extract\%FICHIER%" goto fichier_absent
docker compose exec backend python -W ignore manage.py import_factures_ouvertes --fichier "/app/hypersoft_extract/%FICHIER%" --dry-run
echo.
set "ok="
set /p ok=Importer reellement ? (o/n) :
if /i not "%ok%"=="o" goto menu
docker compose exec backend python -W ignore manage.py import_factures_ouvertes --fichier "/app/hypersoft_extract/%FICHIER%" --report "/app/hypersoft_extract/%FICHIER%.rapport.csv"
echo Rapport : hypersoft_extract\%FICHIER%.rapport.csv
goto pause_menu

:fichier_absent
echo [ERREUR] hypersoft_extract\%FICHIER% introuvable.
goto pause_menu

:nettoyer
docker compose exec backend python -W ignore manage.py nettoyer_donnees_demo
if errorlevel 1 goto pause_menu
echo.
echo ATTENTION : suppression definitive. Une sauvegarde de la base est faite juste avant.
set "ok="
set /p ok=Tapez SUPPRIMER pour confirmer :
if not "%ok%"=="SUPPRIMER" goto menu
if not exist backups mkdir backups
for /f %%t in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd_HHmm"') do set STAMP=%%t
docker exec postgres-db pg_dump -U postgres -F c jetcontrol > "backups\avant_nettoyage_%STAMP%.dump"
if errorlevel 1 goto sauvegarde_echec
echo Sauvegarde faite : backups\avant_nettoyage_%STAMP%.dump
docker compose exec backend python -W ignore manage.py nettoyer_donnees_demo --executer
goto pause_menu

:sauvegarde_echec
echo [ERREUR] La sauvegarde a echoue : rien n'a ete supprime.
goto pause_menu

:modele
docker compose exec backend python -W ignore manage.py import_factures_ouvertes --modele "/app/hypersoft_extract/modele_factures_ouvertes.xlsx"
echo Modele : hypersoft_extract\modele_factures_ouvertes.xlsx
goto pause_menu

:parametres
docker compose exec backend python -W ignore manage.py configurer_parametres
if errorlevel 1 goto pause_menu
echo.
set "ok="
set /p ok=Appliquer ces changements ? (o/n) :
if /i not "%ok%"=="o" goto menu
docker compose exec backend python -W ignore manage.py configurer_parametres --executer
goto pause_menu

:choisir_dossier
echo Dossiers Hypersoft disponibles dans hypersoft_dossier :
dir /b /ad hypersoft_dossier 2>nul
echo.
set "DOSSIER="
set /p DOSSIER=Nom du dossier (ex. CRJETC-26) :
if "%DOSSIER%"=="" exit /b 1
if exist "hypersoft_dossier\%DOSSIER%" exit /b 0
echo [ERREUR] hypersoft_dossier\%DOSSIER% introuvable.
exit /b 1

:pause_menu
echo.
pause
goto menu
