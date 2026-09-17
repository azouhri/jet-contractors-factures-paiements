@echo off
setlocal
cd /d "%~dp0"
echo ============================================================
echo  JetControl - 3/3 Initialisation des donnees (premiere fois)
echo ============================================================
echo.
echo Cree :
echo   - les comptes utilisateurs de test (mot de passe : test123)
echo       admin@jet-contractors.bj (administrateur)
echo       assistant1@ / accountant1@ / manager1@ / treasury1@jet-contractors.bj (et ...2@)
echo   - les donnees de reference : devises, taux de TVA, plan comptable de base (4 chiffres),
echo     societe Jet Contractors + 2 comptes bancaires XOF (numeros fictifs, a corriger dans Parametres),
echo     5 fournisseurs et articles d'exemple.
echo.
echo Relancer ce script ne cree pas de doublons (les elements existants sont conserves).
echo.
set /p go=Continuer ? (o/n) :
if /i not "%go%"=="o" exit /b 0

docker compose exec backend python manage.py seed_users
if errorlevel 1 goto err
docker compose exec backend python manage.py seed_data
if errorlevel 1 goto err
echo.
echo [OK] Donnees initiales creees.
echo.
echo Prochaines etapes :
echo   1. Se connecter sur http://127.0.0.1/ avec admin@jet-contractors.bj / test123 et CHANGER le mot de passe (Profil)
echo   2. Utilisateurs : creer les vrais comptes, desactiver les comptes de test
echo   3. Parametres > Entreprises : corriger les comptes bancaires (numeros, SWIFT, un compte par devise)
echo   4. importer-hypersoft.bat : plan comptable et fournisseurs reels depuis Hypersoft
pause
exit /b 0
:err
echo [ERREUR] Une commande a echoue. Verifiez que les services sont demarres (etat.bat).
pause
exit /b 1
