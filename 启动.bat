@echo off
cd /d "%~dp0"
set "PYTHONIOENCODING=utf-8"

rem Prefer the managed venv (pywebview preinstalled), fallback to system python.
set "PYVENV=C:/Users/Cecily.Chen/.workbuddy/binaries/python/envs/default/Scripts/python.exe"
if exist "%PYVENV%" (
  "%PYVENV%" -c "import webview" >nul 2>&1
  if not errorlevel 1 (
    echo [vocab-vscode] starting with venv python ...
    "%PYVENV%" app.py
    if errorlevel 1 pause
    exit /b
  )
)

where python >nul 2>&1
if errorlevel 1 (
  echo [ERROR] python not found. Please install Python 3.9+ first.
  pause
  exit /b 1
)

python -c "import webview" >nul 2>&1
if errorlevel 1 (
  echo [vocab-vscode] installing pywebview ...
  python -m pip install pywebview
)

python app.py
if errorlevel 1 pause
