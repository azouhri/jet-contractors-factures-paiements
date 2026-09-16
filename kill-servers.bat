@echo off
echo Killing all server processes...

REM Kill processes using port 8000 (Django/Daphne)
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :8000') do (
    echo Killing process with PID: %%a
    taskkill /F /PID %%a
)

REM Kill processes using port 3000 (Next.js)
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3000') do (
    echo Killing process with PID: %%a
    taskkill /F /PID %%a
)

REM Kill any remaining Node.js and Python processes related to the project
taskkill /F /IM node.exe /FI "WINDOWTITLE eq *JetControl*" 2>nul
taskkill /F /IM python.exe /FI "WINDOWTITLE eq *JetControl*" 2>nul
taskkill /F /IM daphne.exe /FI "WINDOWTITLE eq *JetControl*" 2>nul

echo All server processes have been terminated. 