@echo off
REM Start servers script for JetControl app

echo Starting servers for JetControl application...

REM Start backend server in a new command window
start cmd /k "cd backend && set DJANGO_SETTINGS_MODULE=core.settings&& poetry run daphne -b 0.0.0.0 -p 8000 core.asgi:application"

REM Start frontend server in another command window
start cmd /k "cd frontend && npm run dev"

echo Both servers started. Check the separate terminal windows for logs.
echo Backend: http://localhost:8000
echo Frontend: http://localhost:3000 (or as configured in your frontend) 