@echo off
REM ======================================================================
REM  AGE and EMOTION DETECTOR - one-click launcher (same idea as RUN_SMART_EYE.bat)
REM  Double-click. It:
REM    1. finds Python 3.12 (installs it with winget if needed)
REM    2. puts the SAVED models in 4_Menna_Backend\models (from the Drive download in Downloads/Documents) - never trains
REM    3. creates the backend environment once in %LOCALAPPDATA%\AGE_EMOTION_backend_venv
REM    4. starts the backend on http://127.0.0.1:8010 (minimized window; 8000 is left free for Smart Eye)
REM    5. starts the frontend on port 5173 (minimized window)
REM    6. opens the app in its OWN window (Edge / Chrome app mode, no browser tabs or address bar)
REM  Colab backend instead of the local one: put its link in backend_url.txt next to this file.
REM  Stop everything: STOP_AGE_EMOTION.bat
REM ======================================================================
setlocal EnableExtensions
title AGE and EMOTION DETECTOR - starting
cd /d "%~dp0"
set "ROOT=%~dp0"
set "BACKEND=%ROOT%4_Menna_Backend"
set "FRONTEND=%ROOT%5_Ibrahim_Frontend"
set "TOOLS=%ROOT%tools"
set "VENV=%LOCALAPPDATA%\AGE_EMOTION_backend_venv"
set "VPY=%VENV%\Scripts\python.exe"
set "APP_URL=http://localhost:5173/"
set "PS=powershell -NoProfile -ExecutionPolicy Bypass"

echo ============================================================
echo   AGE and EMOTION DETECTOR - starting
echo ============================================================

if not exist "%BACKEND%\app\main.py" (
  echo [ERROR] 4_Menna_Backend\app\main.py not found. Keep this file in the project folder.
  goto :fail
)
if not exist "%FRONTEND%\package.json" (
  echo [ERROR] 5_Ibrahim_Frontend\package.json not found. Keep this file in the project folder.
  goto :fail
)

REM ---------- Colab backend? (backend_url.txt) ----------
set "BACKEND_URL="
if exist "%ROOT%backend_url.txt" for /f "usebackq tokens=* delims= " %%u in ("%ROOT%backend_url.txt") do if not defined BACKEND_URL set "BACKEND_URL=%%u"
if defined BACKEND_URL if /i not "%BACKEND_URL:~0,4%"=="http" set "BACKEND_URL="
if defined BACKEND_URL (
  echo [ OK ] Using the Colab backend from backend_url.txt: %BACKEND_URL%
  goto :frontend
)
set "BACKEND_URL=http://127.0.0.1:8010"

REM ---------- 1. Python 3.10 - 3.13 (3.12 preferred) ----------
set "PYCMD="
for %%v in (3.12 3.11 3.13 3.10) do if not defined PYCMD py -%%v -c "import sys" >nul 2>nul && set "PYCMD=py -%%v"
if not defined PYCMD python -c "import sys; sys.exit(0 if (3,10) <= sys.version_info[:2] <= (3,13) else 1)" >nul 2>nul && set "PYCMD=python"
if not defined PYCMD (
  echo [ .. ] Python 3.12 not found - installing it with winget ^(one time^)...
  winget install -e --id Python.Python.3.12 --accept-source-agreements --accept-package-agreements
  py -3.12 -c "import sys" >nul 2>nul && set "PYCMD=py -3.12"
)
if not defined PYCMD (
  echo [ERROR] TensorFlow needs Python 3.10 - 3.13. Install Python 3.12 from python.org, then run this again.
  goto :fail
)
echo [ OK ] Python: %PYCMD%

REM ---------- 2. Saved models (no training) ----------
%PYCMD% "%TOOLS%\get_models.py" "%BACKEND%\models"
if errorlevel 1 goto :fail

REM ---------- 3. Backend environment (first run only) ----------
if not exist "%VPY%" (
  echo [ .. ] Creating the backend environment ^(first run only^)...
  %PYCMD% -m venv "%VENV%"
  if errorlevel 1 goto :fail
)
if not exist "%VENV%\aed_installed_v1.txt" (
  echo [ .. ] Installing TensorFlow and the backend libraries ^(first run only, 5-10 minutes^)...
  "%VPY%" -m pip install --upgrade pip >nul
  "%VPY%" -m pip install -r "%BACKEND%\requirements-dl.txt"
  if errorlevel 1 (
    echo [ERROR] pip install failed - check the internet connection and run this again.
    goto :fail
  )
  echo ok> "%VENV%\aed_installed_v1.txt"
)
if not exist "%BACKEND%\.env" copy /y "%BACKEND%\.env.example" "%BACKEND%\.env" >nul
echo [ OK ] Backend environment ready

REM ---------- 4. Start the backend (if it is not already running) ----------
REM an older version of this launcher used port 8000, which Smart Eye needs: stop it there
%PS% -File "%TOOLS%\stop_backend.ps1" -OldPortOnly >nul 2>nul
%PS% -File "%TOOLS%\wait_url.ps1" -Url "%BACKEND_URL%/health" -Seconds 2 -Health >nul 2>nul
if not errorlevel 1 (
  echo [ OK ] Backend already running
  goto :frontend
)
echo [ .. ] Starting the backend and loading the saved models ^(1-3 minutes^)...
start "Age and Emotion Detector - backend (keep open)" /min "%BACKEND%\serve_saved_models.bat"
%PS% -File "%TOOLS%\wait_url.ps1" -Url "%BACKEND_URL%/health" -Seconds 420 -Health
if errorlevel 1 (
  echo [ERROR] The backend did not start. Last lines of 4_Menna_Backend\backend.log:
  %PS% -Command "Get-Content -Tail 25 '%BACKEND%\backend.log'"
  goto :fail
)
echo [ OK ] Backend ready: %BACKEND_URL%/docs

:frontend
REM ---------- 5. Node.js (Vite needs 20.19+ or 22.12+) ----------
set "NODE_VERSION="
for /f "delims=" %%v in ('node -v 2^>nul') do set "NODE_VERSION=%%v"
if not defined NODE_VERSION (
  echo [ .. ] Node.js not found - installing Node.js LTS with winget ^(one time^)...
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  echo.
  echo [INFO] Node.js installed. Close this window and double-click RUN_AGE_EMOTION.bat again.
  goto :fail
)
echo [ OK ] Node.js %NODE_VERSION%

REM ---------- 6. Start the frontend (if it is not already running) ----------
%PS% -File "%TOOLS%\wait_url.ps1" -Url "%APP_URL%" -Seconds 2 >nul 2>nul
if not errorlevel 1 (
  echo [ .. ] Frontend already running - restarting it so the latest version is used...
  call "%FRONTEND%\STOP.bat" < nul >nul 2>nul
  timeout /t 2 >nul
)
echo [ .. ] Starting the frontend ^(first run installs it, 1-3 minutes^)...
set "OPEN_BROWSER=0"
start "Age and Emotion Detector - frontend (keep open)" /min "%FRONTEND%\START.bat"
%PS% -File "%TOOLS%\wait_url.ps1" -Url "%APP_URL%" -Seconds 600
if errorlevel 1 (
  echo [ERROR] The frontend did not start. Open the minimized "frontend" window to see why.
  goto :fail
)
echo [ OK ] Frontend ready

:open
REM ---------- 7. Open the app in its own window ----------
set "BROWSER="
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "BROWSER=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if defined BROWSER (
  start "" "%BROWSER%" --app=%APP_URL% --window-size=1440,920 --new-window
) else (
  start "" %APP_URL%
)

echo.
echo ============================================================
echo   The app is open.
echo   Tablet (hologram): connect it to the laptop's Mobile hotspot
echo   or the same Wi-Fi, then open in Chrome:
echo       http://192.168.137.1:5173/hologram    ^(Windows hotspot^)
echo   other addresses: open the minimized "frontend" window
echo   If the tablet cannot open it, run once in an ADMIN cmd:
echo     netsh advfirewall firewall add rule name="Age Emotion hologram" dir=in action=allow protocol=TCP localport=5173 profile=private,public
echo   Stop everything: STOP_AGE_EMOTION.bat
echo ============================================================
echo This window closes in a few seconds. The app keeps running.
timeout /t 10 >nul
endlocal & exit /b 0

:fail
echo.
pause
endlocal & exit /b 1
