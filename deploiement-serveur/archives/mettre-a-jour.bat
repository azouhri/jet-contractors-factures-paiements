@echo off
setlocal
cd /d "%~dp0"
echo ============================================================
echo  JetControl - Mise a jour (nouvelles images .tar recues)
echo ============================================================
echo Copier d'abord les nouveaux fichiers jetcontrol-backend.tar / jetcontrol-frontend.tar dans images\
set /p go=Continuer ? (o/n) : 
if /i not "%go%"=="o" exit /b 0
call sauvegarder-base.bat
docker load -i images\jetcontrol-backend.tar
docker load -i images\jetcontrol-frontend.tar
docker compose up -d
echo [OK] Mise a jour appliquee (migrations executees au demarrage). Verifier avec etat.bat
pause
