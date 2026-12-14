@echo off
REM ============================================================
REM  Age and Emotion Detector - one-click launcher (Windows CMD)
REM  Double-click this file. It will:
REM    1. check Node.js (^20.19 or 22.12+) and npm
REM    2. run "npm install" only if dependencies are missing
REM    3. create .env from .env.example if .env is missing
REM    4. start Vite on 0.0.0.0:5173 (reachable from the tablet)
REM    5. show the local URL, the network URL(s) and the /hologram URL
REM  Keep this window open while you use the app.
REM  To stop: press Ctrl+C here, close this window, or run STOP.bat
REM ============================================================
setlocal EnableExtensions
title Age and Emotion Detector - server
cd /d "%~dp0"
set "PORT=5173"
if not defined OPEN_BROWSER set "OPEN_BROWSER=1"

echo.
echo  ==========================================================
echo     AGE and EMOTION DETECTOR  -  frontend launcher
echo  ==========================================================
echo   Project folder: "%CD%"
echo.

REM ---------- 1. Node.js and npm ----------
where node >nul 2>nul
if errorlevel 1 goto :no_node
set "NODE_VERSION="
for /f "delims=" %%v in ('node -v 2^>nul') do set "NODE_VERSION=%%v"
if not defined NODE_VERSION goto :no_node
set "NODE_VER_NUM=%NODE_VERSION:v=%"
set "NODE_MAJOR=0"
set "NODE_MINOR=0"
for /f "tokens=1,2 delims=." %%a in ("%NODE_VER_NUM%") do (
  set "NODE_MAJOR=%%a"
  set "NODE_MINOR=%%b"
)
call :check_node_version
if errorlevel 1 goto :old_node
echo  [OK] Node.js %NODE_VERSION%
where npm >nul 2>nul
if errorlevel 1 goto :no_node
echo  [OK] npm found

REM ---------- 2. Dependencies (install only when needed) ----------
set "NEED_INSTALL=0"
if not exist "node_modules\.package-lock.json" set "NEED_INSTALL=1"
if not exist "node_modules\vite\package.json" set "NEED_INSTALL=1"
if not exist "node_modules\react\package.json" set "NEED_INSTALL=1"
if not exist "node_modules\react-dom\package.json" set "NEED_INSTALL=1"
if not exist "node_modules\three\package.json" set "NEED_INSTALL=1"
if not exist "node_modules\@react-three\fiber\package.json" set "NEED_INSTALL=1"
if not exist "node_modules\@react-three\drei\package.json" set "NEED_INSTALL=1"
if not exist "node_modules\axios\package.json" set "NEED_INSTALL=1"
if not exist "node_modules\qrcode\package.json" set "NEED_INSTALL=1"
if "%NEED_INSTALL%"=="0" goto :deps_ok
echo  [..] Dependencies missing - running "npm install" ^(first run only, needs internet, 1-3 minutes^)...
echo.
call npm install
if errorlevel 1 goto :install_failed
echo.
echo  [OK] Dependencies installed
goto :deps_done
:deps_ok
echo  [OK] Dependencies already installed
:deps_done

REM ---------- 3. Environment file ----------
if exist ".env" goto :env_ok
if not exist ".env.example" goto :env_missing
copy /y ".env.example" ".env" >nul
echo  [OK] Created .env from .env.example ^(demo/mock mode by default^)
goto :env_done
:env_ok
echo  [OK] .env found
goto :env_done
:env_missing
echo  [i]  No .env or .env.example found - using built-in defaults
:env_done

REM ---------- 4. Port 5173 already in use? ----------
netstat -ano -p tcp | findstr /R /C:":%PORT% .*LISTENING" >nul
if errorlevel 1 goto :port_free
call :is_our_app
if errorlevel 1 goto :port_taken
REM Our app is running - but is it the CURRENT version (voice assistant + tablet reports)?
call :is_current
if not errorlevel 1 goto :already_running
goto :restart_outdated
:port_free

REM ---------- 5. Addresses ----------
echo.
echo  ----------------------------------------------------------
echo   This computer:   http://localhost:%PORT%/
echo   Network URL^(s^) - open the hologram on the tablet ^(same Wi-Fi^):
call :show_network_urls
echo  ----------------------------------------------------------
echo   * Keep this window open while you use the app.
echo   * To stop: press Ctrl+C here ^(then Y^), close this window, or run STOP.bat
echo   * If Windows Firewall asks about Node.js: tick "Private networks", click Allow.
echo  ----------------------------------------------------------
echo.
if "%OPEN_BROWSER%"=="1" start "" /min powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 5; Start-Process 'http://localhost:%PORT%/'"

REM ---------- 6. Start Vite on all network interfaces (foreground) ----------
call npm run dev -- --host 0.0.0.0 --port %PORT% --strictPort
echo.
echo  The server has stopped. You can close this window.
pause
exit /b 0


REM ======================= helpers ============================

:check_node_version
REM Vite 8 needs Node ^20.19.0 or >=22.12.0  (exit code 0 = OK, 1 = too old)
if %NODE_MAJOR% GEQ 23 exit /b 0
if %NODE_MAJOR% EQU 22 if %NODE_MINOR% GEQ 12 exit /b 0
if %NODE_MAJOR% EQU 20 if %NODE_MINOR% GEQ 19 exit /b 0
exit /b 1

:is_our_app
REM exit code 0 only if the server on the port is THIS project
REM (it answers /__hologram/info, served by vite-plugins/hologramRelay.js)
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 4 -Uri 'http://127.0.0.1:%PORT%/__hologram/info'; if ($r.Content -match 'displays') { exit 0 } else { exit 2 } } catch { exit 1 }" >nul 2>nul
exit /b %errorlevel%

:is_current
REM exit code 0 only if the running server has the current plugins
REM (/__hologram/info lists its features since the voice-assistant update)
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 4 -Uri 'http://127.0.0.1:%PORT%/__hologram/info'; if (($r.Content -match 'display-events') -and ($r.Content -match 'assistant')) { exit 0 } else { exit 2 } } catch { exit 1 }" >nul 2>nul
exit /b %errorlevel%

:restart_outdated
echo.
echo  [i] An OLDER copy of this app's server is still running on port %PORT%.
echo      It was started before the last update, so it is missing new features
echo      ^(AI assistant, tablet reports^) and the page can show errors.
echo      Stopping it and starting the current version...
set "LAST_PID="
for /f "tokens=5" %%p in ('netstat -ano -p tcp ^| findstr /R /C:":%PORT% .*LISTENING"') do call :stop_old_pid %%p
timeout /t 2 /nobreak >nul
netstat -ano -p tcp | findstr /R /C:":%PORT% .*LISTENING" >nul
if errorlevel 1 goto :port_free
echo  [!!] Could not stop the old server. Close its START.bat window ^(or run STOP.bat^), then run START.bat again.
goto :fail

:stop_old_pid
set "PID=%~1"
if "%PID%"=="0" exit /b 0
if "%PID%"=="%LAST_PID%" exit /b 0
set "LAST_PID=%PID%"
REM Same safety rule as STOP.bat: only node.exe, and only after /__hologram/info answered as this project
tasklist /FI "PID eq %PID%" /FI "IMAGENAME eq node.exe" /NH | findstr /I "node.exe" >nul
if errorlevel 1 exit /b 0
echo  Stopping old server ^(node.exe, PID %PID%^)...
taskkill /PID %PID% /T /F >nul 2>nul
exit /b 0

:show_network_urls
set "FOUND_IP=0"
for /f "delims=" %%u in ('powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' -and $_.InterfaceAlias -notmatch 'vEthernet|VMware|VirtualBox|Loopback|WSL|Bluetooth|Hyper-V|Docker|Tailscale|ZeroTier' } | ForEach-Object { $_.IPAddress + '|' + $_.InterfaceAlias }" 2^>nul') do call :print_ip "%%u"
if "%FOUND_IP%"=="1" exit /b 0
REM Fallback without PowerShell: every IPv4 address reported by ipconfig
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /C:"IPv4"') do call :print_ip "%%a"
if "%FOUND_IP%"=="0" echo     ^(no network address found - connect this computer to Wi-Fi or Ethernet^)
exit /b 0

:print_ip
REM argument: "IP|Adapter name"  or  " IP" (from ipconfig)
for /f "tokens=1,* delims=|" %%i in ("%~1") do (
  for /f "tokens=* delims= " %%t in ("%%i") do (
    echo     Network:  http://%%t:%PORT%/
    echo     Hologram: http://%%t:%PORT%/hologram   %%j
  )
)
set "FOUND_IP=1"
exit /b 0

:already_running
echo.
echo  [i] The app is ALREADY RUNNING on port %PORT% - not starting a second copy.
echo.
echo   This computer:   http://localhost:%PORT%/
call :show_network_urls
echo.
echo   To restart it: run STOP.bat, then START.bat again.
if "%OPEN_BROWSER%"=="1" start "" "http://localhost:%PORT%/"
echo.
pause
exit /b 0

:port_taken
echo.
echo  [!!] Port %PORT% is being used by ANOTHER program ^(not this project^).
echo       Close that program and run START.bat again.
echo       To see which program it is:  netstat -ano ^| findstr :%PORT%
goto :fail

:no_node
echo  [!!] Node.js is not installed ^(or not on PATH^).
echo       1. Download the LTS version from https://nodejs.org
echo       2. Install it with the default options, then restart Windows if asked
echo       3. Double-click START.bat again
if "%OPEN_BROWSER%"=="1" start "" "https://nodejs.org/en/download"
goto :fail

:old_node
echo  [!!] Node.js %NODE_VERSION% is too old. This project ^(Vite 8^) needs
echo       Node.js 20.19+ or 22.12+. Install the current LTS from https://nodejs.org
goto :fail

:install_failed
echo.
echo  [!!] "npm install" failed. Check the internet connection and run START.bat again.
goto :fail

:fail
echo.
pause
exit /b 1
