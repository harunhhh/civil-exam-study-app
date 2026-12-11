@echo off
rem Whole DB and referenced images (daily check; two months / after exam)
rem Called from Windows Task Scheduler. See docs/design/db.md.
rem Usage: backup.bat [path\to\python.exe]
rem Keep this file ASCII only: cmd.exe reads .bat files with the OS code page (cp932).

rem Move to backend\ so that backend\.env is read.
cd /d "%~dp0..\.."
if errorlevel 1 exit /b 1

set "PY=%~1"
if "%PY%"=="" set "PY=python"
rem Write the log in UTF-8.
set PYTHONUTF8=1

if not exist "..\data" mkdir "..\data"
if errorlevel 1 exit /b 1
echo ===== %date% %time% >> "..\data\backup.log"
"%PY%" -m scripts.backup_db --require-volume >> "..\data\backup.log" 2>&1
set "SHIKAKU_BACKUP_RESULT=%errorlevel%"
echo Result: %SHIKAKU_BACKUP_RESULT% >> "..\data\backup.log"
if not "%SHIKAKU_BACKUP_RESULT%"=="0" echo Backup failed. Review data\backup.log. 1>&2
exit /b %SHIKAKU_BACKUP_RESULT%
