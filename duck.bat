@echo off
setlocal enabledelayedexpansion

set "DIR=%~dp0"
set "SERVER=%DIR%server.py"
set "URL=http://127.0.0.1:8080"

:check_running
set "PID="
for /f "tokens=*" %%P in ('powershell -NoProfile -Command "(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*server.py*' -and $_.Name -like 'python*' } | Select-Object -First 1 -ExpandProperty ProcessId)"') do set "PID=%%P"

echo ==================================
echo   Offline Mallards Launcher (Windows)
echo ==================================
if defined PID (
    echo   Status: RUNNING (PID !PID!^)
    echo   URL:    %URL%
) else (
    echo   Status: STOPPED
)
echo.
echo   1^) Start Offline Mallards
echo   2^) Stop Offline Mallards
echo.
set /p "CHOICE=Choose an option (1 or 2): "

if "%CHOICE%"=="1" (
    if defined PID (
        echo.
        echo Offline Mallards is already running at %URL% (PID !PID!^).
        pause
        exit /b 0
    )
    echo.
    echo Starting Offline Mallards...
    start "Offline Mallards" /min python "%SERVER%"
    timeout /t 2 /nobreak >nul
    echo Started! Open: %URL%
    pause
    exit /b 0
)

if "%CHOICE%"=="2" (
    if not defined PID (
        echo.
        echo Offline Mallards is not currently running.
        pause
        exit /b 0
    )
    echo.
    echo Stopping Offline Mallards (PID !PID!^)...
    taskkill /PID !PID! /T /F >nul 2>&1
    taskkill /IM kiwix-serve.exe /F >nul 2>&1
    echo Stopped!
    pause
    exit /b 0
)

echo.
echo Invalid option. Please enter 1 or 2.
pause
exit /b 1
