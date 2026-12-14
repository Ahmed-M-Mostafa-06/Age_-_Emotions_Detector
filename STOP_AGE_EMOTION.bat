@echo off
REM Stops this project's frontend (port 5173) and backend (port 8010). Nothing else is touched.
setlocal EnableExtensions
title AGE and EMOTION DETECTOR - stop
cd /d "%~dp0"
call "%~dp05_Ibrahim_Frontend\STOP.bat" < nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\stop_backend.ps1"
echo.
echo Done. Start again with RUN_AGE_EMOTION.bat
timeout /t 5 >nul
