@echo off
REM Started (minimized) by RUN_AGE_EMOTION.bat. Serves the SAVED models from backend\models - never trains.
REM Keep this window open while you use the app. Log: backend\backend.log
title Age and Emotion Detector - backend (keep open)
cd /d "%~dp0"
set "KERAS_BACKEND=tensorflow"
echo Backend running on http://127.0.0.1:8010/docs  (log: backend\backend.log). Close this window to stop it.
"%LOCALAPPDATA%\AGE_EMOTION_backend_venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8010 > backend.log 2>&1
