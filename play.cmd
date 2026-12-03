@echo off
setlocal
cd /d "%~dp0"
set PYTHONUTF8=1
if not exist ".venv\Scripts\python.exe" (
  python -m venv .venv || goto failed
)
".venv\Scripts\python.exe" -c "import backend.main,uvicorn,openpyxl,tzdata" 2>nul
if errorlevel 1 (
  ".venv\Scripts\python.exe" -m pip install -r backend\requirements.txt || goto failed
)
if not exist "frontend\dist\index.html" (
  call npm.cmd --prefix frontend ci || goto failed
  call npm.cmd --prefix frontend run build || goto failed
)
echo QaidaQashan  http://127.0.0.1:8000
".venv\Scripts\python.exe" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
if errorlevel 1 goto failed
exit /b 0
:failed
pause
exit /b 1

