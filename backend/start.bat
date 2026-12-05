@echo off
rem Elektroswiadomosc backend — dwuklik uruchamia FastAPI na http://127.0.0.1:8000 (analogicznie do NASA MOTHER/start.bat)
cd /d "%~dp0"
title ELEKTROSWIADOMOSC BACKEND (port 8000)

if not exist ".venv\Scripts\python.exe" (
  echo [BACKEND] Tworzenie srodowiska Python 3.13...
  py -3.13 -m venv .venv
  if errorlevel 1 (
    echo [BACKEND] Blad: wymaga Python 3.12+.
    pause
    exit /b 1
  )
  ".venv\Scripts\python.exe" -m pip install --quiet -e .
)

echo [BACKEND] Start serwera FastAPI na http://127.0.0.1:8000 ...
".venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000
pause
