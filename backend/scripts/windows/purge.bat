@echo off
rem Purge soft-deleted rows older than 1 year (runs yearly; takes a backup first)
rem Called from Windows Task Scheduler. See docs/design/db.md.
rem Usage: purge.bat [path\to\python.exe]
rem Keep this file ASCII only: cmd.exe reads .bat files with the OS code page (cp932).

rem Move to backend\ so that backend\.env is read.
cd /d "%~dp0..\.."

set "PY=%~1"
if "%PY%"=="" set "PY=python"
rem Write the log in UTF-8.
set PYTHONUTF8=1

if not exist "..\data" mkdir "..\data"
echo ===== %date% %time% >> "..\data\purge.log"
"%PY%" -m scripts.purge_deleted >> "..\data\purge.log" 2>&1
exit /b %errorlevel%
