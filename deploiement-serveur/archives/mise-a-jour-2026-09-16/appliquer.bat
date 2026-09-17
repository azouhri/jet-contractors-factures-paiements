@echo off
setlocal
cd /d "%~dp0"
echo ============================================================
echo  Mise a jour du 16/09/2026
echo  Lecture Hypersoft, articles, factures ouvertes, nettoyage
echo ============================================================
echo.
docker inspect backend >nul 2>&1
if errorlevel 1 goto pas_de_backend

set ERR=0
call :copie utils\hypersoft_hf55.py utils\hypersoft_hf55.py
call :copie utils\factures_ouvertes.py utils\factures_ouvertes.py
call :copie commands\hypersoft_extract.py management\commands\hypersoft_extract.py
call :copie commands\hypersoft_import_referentiels.py management\commands\hypersoft_import_referentiels.py
call :copie commands\hypersoft_factures_ouvertes.py management\commands\hypersoft_factures_ouvertes.py
call :copie commands\import_factures_ouvertes.py management\commands\import_factures_ouvertes.py
call :copie commands\hypersoft_articles.py management\commands\hypersoft_articles.py
call :copie commands\nettoyer_donnees_demo.py management\commands\nettoyer_donnees_demo.py
if not "%ERR%"=="0" goto echec

echo.
echo Redemarrage du backend...
docker restart backend >nul
if errorlevel 1 goto echec

echo Verification des nouvelles commandes...
set OK=1
for %%C in (hypersoft_articles hypersoft_factures_ouvertes import_factures_ouvertes nettoyer_donnees_demo) do (
    docker exec backend python -W ignore manage.py help %%C >nul 2>&1 || set OK=0
)
if "%OK%"=="0" goto echec

echo.
echo [OK] Mise a jour appliquee. Lancer maintenant reprise-donnees.bat
echo.
echo Rappel : cette mise a jour est copiee dans le conteneur. Elle reste en place apres un
echo redemarrage de Docker ou de Windows, mais pas apres arreter.bat : relancer alors ce script.
pause
exit /b 0

:copie
docker cp "fichiers\%~1" "backend:/app/invoicing/%~2" >nul
if errorlevel 1 (
    echo   [ERREUR] copie de %~1
    set ERR=1
    exit /b 1
)
echo   copie : %~2
exit /b 0

:pas_de_backend
echo [ERREUR] Le conteneur backend ne tourne pas : lancer d'abord 2-demarrer.bat
pause
exit /b 1

:echec
echo.
echo [ERREUR] La mise a jour n'a pas abouti. Envoyer une capture de cette fenetre.
pause
exit /b 1
