@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
echo ============================================================
echo  Jet Contractors - Acces depuis les postes du reseau (sans rebuild)
echo ============================================================
echo.
echo Ce script : 1) ouvre le port HTTP dans le pare-feu Windows, 2) verifie que nginx
echo             est publie sur toutes les interfaces, 3) teste l'URL depuis ce serveur.
echo A lancer en tant qu'administrateur (clic droit ^> Executer en tant qu'administrateur).
echo.

REM --- port HTTP depuis .env (defaut 80)
set PORT=80
for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if /i "%%A"=="HTTP_PORT" set PORT=%%B
)
echo Port HTTP configure : %PORT%
echo.

REM --- 1) pare-feu
net session >nul 2>&1
if errorlevel 1 (
    echo [ATTENTION] Pas de droits administrateur : la regle de pare-feu ne peut pas etre creee.
    echo             Relancez ce script en tant qu'administrateur, ou executez :
    echo             netsh advfirewall firewall add rule name="jetpay-server HTTP" dir=in action=allow protocol=TCP localport=%PORT%
) else (
    netsh advfirewall firewall delete rule name="jetpay-server HTTP" >nul 2>&1
    netsh advfirewall firewall add rule name="jetpay-server HTTP" dir=in action=allow protocol=TCP localport=%PORT% profile=any >nul
    if errorlevel 1 (
        echo [ERREUR] Creation de la regle de pare-feu echouee.
    ) else (
        echo [OK] Regle de pare-feu "jetpay-server HTTP" : port TCP %PORT% entrant autorise.
    )
)
echo.

REM --- 2) nginx publie sur 0.0.0.0 ?
echo Publication du port par Docker :
docker port nginx 80 2>nul
docker port nginx 80 2>nul | findstr /c:"0.0.0.0:%PORT%" >nul
if errorlevel 1 (
    echo [ATTENTION] nginx n'est pas publie sur 0.0.0.0:%PORT%. Verifiez que les services sont demarres ^(etat.bat^)
    echo             et que HTTP_PORT dans .env vaut %PORT%.
) else (
    echo [OK] nginx ecoute sur toutes les interfaces, port %PORT%.
)
echo.

REM --- 3) adresses du serveur, classees, et URL a donner aux equipes
echo Adresses IPv4 de ce serveur (test de http://IP:%PORT%/health depuis le serveur) :
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0lister-adresses.ps1" -Port %PORT%
echo.
echo Si un portable n'arrive pas a ouvrir l'URL alors qu'elle "repond" ici :
echo   - antivirus / pare-feu tiers sur le serveur (autoriser le port %PORT%),
echo   - le portable n'est pas sur le meme reseau / VLAN que le serveur.
pause
