@echo off
setlocal EnableDelayedExpansion

cd /d "%~dp0.."

if "%GAPV4_HOME%"=="" set "GAPV4_HOME=D:\gapv4-docker"
set "ENV_DIR=%GAPV4_HOME%\env"
set "STACK_ENV=%ENV_DIR%\stack.env"

set "STAGE=%~1"
set "BUILD_FLAG="
if /i "%STAGE%"=="rebuild" (
    set "STAGE=prod"
    set "BUILD_FLAG=--no-cache"
)
if "%STAGE%"=="" set "STAGE=prod"
if /i "%~2"=="--no-cache" set "BUILD_FLAG=--no-cache"
if /i "%~2"=="rebuild" set "BUILD_FLAG=--no-cache"

if /i "%STAGE%"=="stop" (
    echo Stopping GAPV4 containers...
    docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml stop
    if errorlevel 1 goto :fail
    goto :done
)

if /i not "%STAGE%"=="prod" if /i not "%STAGE%"=="uat" (
    echo Usage: %~nx0 [prod^|uat^|rebuild^|stop] [--no-cache]
    goto :fail
)

for %%F in (stack.env prod.env uat.env) do (
    if not exist "%ENV_DIR%\%%F" (
        echo [ERROR] Missing file: "%ENV_DIR%\%%F"
        echo Please create env files in "%ENV_DIR%" first ^(or set GAPV4_HOME^).
        goto :fail
    )
)

echo === GAPV4 Windows Docker Deploy (%STAGE%) ===
echo GAPV4_HOME=%GAPV4_HOME%

echo [1/4] Starting database (db-%STAGE%)...
docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml up -d --wait db-%STAGE%
if errorlevel 1 goto :fail

echo [2/4] Building app-%STAGE% image %BUILD_FLAG%...
docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml build %BUILD_FLAG% app-%STAGE%
if errorlevel 1 goto :fail

echo [3/4] Running database migrations...
docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml run --rm --no-deps app-%STAGE% node scripts/migrate.js deploy
if errorlevel 1 goto :fail

echo [4/4] Starting app-%STAGE%, nginx, and cloudflared...
docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml up -d --no-deps --wait app-%STAGE% nginx
if errorlevel 1 goto :fail
docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml up -d --no-deps cloudflared
if errorlevel 1 goto :fail

echo.
echo Done! app-%STAGE%, nginx, and cloudflared are running via Cloudflare Tunnel.
goto :done

:fail
echo.
echo [FAILED] Deploy stopped due to an error above.
pause
exit /b 1

:done
echo %cmdcmdline% | find /i "/c" >nul
if not errorlevel 1 pause
exit /b 0
