@echo off
setlocal enabledelayedexpansion

set "DIR=%~dp0"
set "OM_DIR=%DIR%"
set "SERVER=%DIR%server.py"
set "PORT=8080"
for /f "tokens=*" %%A in ('powershell -NoProfile -Command "try { $c = Get-Content -Raw (Join-Path $env:OM_DIR 'config.json') | ConvertFrom-Json; if ($c.port) { $c.port } else { 8080 } } catch { 8080 }"') do set "PORT=%%A"
set "URL=http://127.0.0.1:%PORT%"

:check_running
set "PID="
for /f "tokens=*" %%P in ('powershell -NoProfile -Command "$s = Join-Path $env:OM_DIR 'server.py'; (Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'python*' -and $_.CommandLine -and ($_.CommandLine.IndexOf($s, [StringComparison]::OrdinalIgnoreCase) -ge 0 -or $_.CommandLine -match '(^|[\s\x22])server\.py([\s\x22]|$)') } | Select-Object -First 1 -ExpandProperty ProcessId)"') do set "PID=%%P"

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
    powershell -NoProfile -Command "Start-Sleep -Seconds 2"
    set "NEW_PID="
    for /f "tokens=*" %%P in ('powershell -NoProfile -Command "$s = Join-Path $env:OM_DIR 'server.py'; (Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'python*' -and $_.CommandLine -and ($_.CommandLine.IndexOf($s, [StringComparison]::OrdinalIgnoreCase) -ge 0 -or $_.CommandLine -match '(^|[\s\x22])server\.py([\s\x22]|$)') } | Select-Object -First 1 -ExpandProperty ProcessId)"') do set "NEW_PID=%%P"
    if defined NEW_PID (
        echo Started! Open: %URL% (PID !NEW_PID!^)
        pause
        exit /b 0
    ) else (
        echo Could not start Offline Mallards.
        echo Run this in a terminal to see the error: python "%SERVER%"
        pause
        exit /b 1
    )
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
    echo Stopped!
    pause
    exit /b 0
)

echo.
echo Invalid option. Please enter 1 or 2.
pause
exit /b 1
