@echo off
setlocal
cd /d "%~dp0"
if not exist "backups" mkdir backups
for /f "tokens=1-3 delims=/ " %%a in ("%date%") do set d=%%c%%b%%a
set t=%time:~0,2%%time:~3,2%
set t=%t: =0%
set f=backups\jetcontractors_%d%_%t%.dump
echo Sauvegarde de la base vers %f% ...
docker exec jetcontractors-db pg_dump -U postgres -F c jetcontractors > "%f%"
if errorlevel 1 (
    echo [ERREUR] Sauvegarde echouee.
    pause
    exit /b 1
)
echo [OK] Base sauvegardee : %f%
echo Pensez aussi a sauvegarder le dossier  media\  (documents, PDF, fichiers Hypersoft).
pause
