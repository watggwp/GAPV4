@echo off
setlocal EnableDelayedExpansion

cd /d "%~dp0.."

if "%GAPV4_HOME%"=="" set "GAPV4_HOME=D:\gapv4-docker"
set "STACK_ENV=%GAPV4_HOME%\env\stack.env"

if not exist "%STACK_ENV%" (
    echo [ERROR] Missing file: "%STACK_ENV%"
    echo Please create stack.env in "%GAPV4_HOME%\env\" ^(or set GAPV4_HOME^).
    goto :fail
)

set "ACTION=%~1"
if not "%ACTION%"=="" goto :RUN_ACTION

:MENU
cls
echo ==========================================
echo        GAPV4 phpMyAdmin Control
echo ==========================================
echo  1. Start phpMyAdmin (http://localhost:8335)
echo  2. Stop phpMyAdmin
echo  3. Status
echo  0. Exit
echo ==========================================
set "CHOICE="
set /p "CHOICE=Select option [0-3] (default 1): "
if "!CHOICE!"=="" set "CHOICE=1"

if "!CHOICE!"=="0" exit /b 0
if "!CHOICE!"=="1" set "ACTION=start" & goto :RUN_ACTION
if "!CHOICE!"=="2" set "ACTION=stop" & goto :RUN_ACTION
if "!CHOICE!"=="3" set "ACTION=status" & goto :RUN_ACTION

echo [ERROR] Invalid option.
pause
goto :MENU

:RUN_ACTION
if /i "%ACTION%"=="start" goto :DO_START
if /i "%ACTION%"=="up" goto :DO_START
if /i "%ACTION%"=="stop" goto :DO_STOP
if /i "%ACTION%"=="down" goto :DO_STOP
if /i "%ACTION%"=="status" goto :DO_STATUS
if /i "%ACTION%"=="ps" goto :DO_STATUS

echo Usage: %~nx0 [start^|stop^|status]
goto :fail

:DO_START
echo Starting phpMyAdmin...
docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml --profile tools up -d phpmyadmin
if errorlevel 1 goto :fail
echo.
echo phpMyAdmin is running at: http://localhost:8335
echo (Servers available: db-prod, db-uat)
goto :done

:DO_STOP
echo Stopping phpMyAdmin...
docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml stop phpmyadmin
if errorlevel 1 goto :fail
echo phpMyAdmin stopped.
goto :done

:DO_STATUS
docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml ps phpmyadmin
if errorlevel 1 goto :fail
goto :done

:fail
echo.
echo [FAILED] Operation stopped due to an error above.
pause
exit /b 1

:done
echo %cmdcmdline% | find /i "/c" >nul
if not errorlevel 1 pause
exit /b 0
