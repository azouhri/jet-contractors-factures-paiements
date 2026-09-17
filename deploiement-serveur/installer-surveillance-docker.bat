@echo off
setlocal
cd /d "%~dp0"
echo ============================================================
echo  Surveillance de Docker Desktop
echo ============================================================
echo Cree une tache planifiee qui, toutes les 5 minutes, relance Docker Desktop
echo si quelqu'un l'a quitte. A lancer depuis la session Windows qui fait tourner
echo Docker (pas besoin d'etre administrateur).
echo.
echo   1 = installer la surveillance
echo   2 = retirer la surveillance
echo   3 = tester (n'execute rien)
echo.
set /p choix=Choix (1/2/3) :

if "%choix%"=="3" (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0surveillance-docker.ps1" -Essai
    pause
    exit /b 0
)

if "%choix%"=="2" (
    powershell -NoProfile -Command "Unregister-ScheduledTask -TaskName 'Surveillance Docker Desktop' -Confirm:$false -ErrorAction SilentlyContinue; if (Get-ScheduledTask -TaskName 'Surveillance Docker Desktop' -ErrorAction SilentlyContinue) { 'echec' } else { 'Surveillance retiree.' }"
    pause
    exit /b 0
)

if not "%choix%"=="1" exit /b 0

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$vbs = Join-Path '%~dp0' 'surveillance-docker.vbs';" ^
  "$action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('\"' + $vbs + '\"');" ^
  "$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME;" ^
  "$trigger.Repetition = (New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)).Repetition;" ^
  "$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited;" ^
  "$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 2);" ^
  "Register-ScheduledTask -TaskName 'Surveillance Docker Desktop' -Description 'Relance Docker Desktop si quelqu''un l''a quitte' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null;" ^
  "Start-ScheduledTask -TaskName 'Surveillance Docker Desktop';" ^
  "$t = Get-ScheduledTask -TaskName 'Surveillance Docker Desktop';" ^
  "'Tache : ' + $t.TaskName + ' - etat : ' + $t.State + ' - utilisateur : ' + $env:USERNAME"
if errorlevel 1 (
    echo [ERREUR] La tache n'a pas pu etre creee.
    pause
    exit /b 1
)
echo.
echo [OK] Surveillance installee. Les relances sont notees dans surveillance-docker.log
echo      Elle fonctionne tant que cette session Windows est ouverte (verrouillee suffit).
pause
