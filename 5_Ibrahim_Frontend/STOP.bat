@echo off
REM ============================================================
REM  Age and Emotion Detector - stop the dev server (Windows CMD)
REM  Stops ONLY this project's server on port 5173:
REM    - the process must be node.exe, AND
REM    - it must answer /__hologram/info (this project's relay).
REM  Other Node.js programs, and anything else on the port, are
REM  never touched. No files are changed.
REM  (Ctrl+C in the START.bat window, or closing it, also works.)
REM ============================================================
setlocal EnableExtensions
title Age and Emotion Detector - stop server
set "PORT=5173"
set "STOPPED=0"
set "REFUSED=0"
set "LAST_PID="

echo.
echo  Looking for the Age and Emotion Detector server on port %PORT%...

netstat -ano -p tcp | findstr /R /C:":%PORT% .*LISTENING" >nul
if errorlevel 1 goto :nothing

call :is_our_app
if errorlevel 1 goto :not_ours

for /f "tokens=5" %%p in ('netstat -ano -p tcp ^| findstr /R /C:":%PORT% .*LISTENING"') do call :stop_pid %%p

if "%STOPPED%"=="1" (
  echo  [OK] Server stopped. Start it again any time with START.bat
) else (
  if "%REFUSED%"=="0" echo  [!!] Could not stop the server. Close the START.bat window instead.
)
goto :end

:nothing
echo  [i] The app is not running ^(nothing is listening on port %PORT%^). Nothing to stop.
goto :end

:not_ours
echo  [!!] Port %PORT% is used, but NOT by this project ^(it does not answer /__hologram/info^).
echo       Nothing was stopped. If the START.bat window is still open, close it there.
goto :end

:end
echo.
pause
exit /b 0

REM ======================= helpers ============================

:is_our_app
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 4 -Uri 'http://127.0.0.1:%PORT%/__hologram/info'; if ($r.Content -match 'displays') { exit 0 } else { exit 2 } } catch { exit 1 }" >nul 2>nul
exit /b %errorlevel%

:stop_pid
set "PID=%~1"
if "%PID%"=="0" exit /b 0
REM netstat lists the same process twice (IPv4 + IPv6): handle each PID once
if "%PID%"=="%LAST_PID%" exit /b 0
set "LAST_PID=%PID%"
tasklist /FI "PID eq %PID%" /FI "IMAGENAME eq node.exe" /NH | findstr /I "node.exe" >nul
if errorlevel 1 (
  echo  [!!] PID %PID% on port %PORT% is not node.exe - not touching it.
  set "REFUSED=1"
  exit /b 0
)
echo  Stopping the project server ^(node.exe, PID %PID%^)...
taskkill /PID %PID% /T /F >nul 2>nul
if not errorlevel 1 set "STOPPED=1"
exit /b 0
