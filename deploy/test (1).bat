@echo off
setlocal EnableExtensions EnableDelayedExpansion

cd /d "%~dp0.."

if "%GAPV4_HOME%"=="" set "GAPV4_HOME=D:\gapv4-docker"
set "ENV_DIR=%GAPV4_HOME%\env"
set "STACK_ENV=%ENV_DIR%\stack.env"
set "LOG_DIR=%GAPV4_HOME%\logs"

set "STAGE=%~1"
set "ARG2=%~2"
set "ARG3=%~3"
set "BUILD_FLAG="
set "TARGET_ENV=prod"
set "SCRIPT_NAME=%~nx0"

:: ==========================================
:: INTERACTIVE MENU (when run with no arguments)
:: ==========================================

if not "%STAGE%"=="" goto :MENU_DONE

:MAIN_MENU
cls
echo ==========================================
echo        GAPV4 Docker Management
echo ==========================================
echo  1. PROD (Default)
echo  2. UAT
echo  3. Stop All Containers
echo  4. Container Status
echo  0. Exit
echo ==========================================

set "ENV_CHOICE="
set /p "ENV_CHOICE=Select option [0-4] (default 1): "

if "!ENV_CHOICE!"=="" set "ENV_CHOICE=1"

if "!ENV_CHOICE!"=="0" exit /b 0
if "!ENV_CHOICE!"=="1" (
    set "TARGET_ENV=prod"
    goto :ACTION_MENU
)
if "!ENV_CHOICE!"=="2" (
    set "TARGET_ENV=uat"
    goto :ACTION_MENU
)
if "!ENV_CHOICE!"=="3" (
    set "STAGE=stop"
    goto :MENU_DONE
)
if "!ENV_CHOICE!"=="4" (
    set "STAGE=status"
    goto :MENU_DONE
)

echo [ERROR] Invalid option.
pause
goto :MAIN_MENU

:ACTION_MENU
cls
echo ==========================================
echo        !TARGET_ENV! MANAGEMENT
echo ==========================================
echo  1. Deploy !TARGET_ENV!
echo  2. Rebuild !TARGET_ENV! (--no-cache)
echo  3. Import SQL to !TARGET_ENV! (Drop and Recreate DB)
echo  4. Stop All Containers
echo  5. View !TARGET_ENV! Logs (last 100 lines)
echo  0. Back
echo ==========================================

set "ACTION_CHOICE="
set /p "ACTION_CHOICE=Select option [0-5]: "

if "!ACTION_CHOICE!"=="0" goto :MAIN_MENU

if "!ACTION_CHOICE!"=="1" (
    set "STAGE=!TARGET_ENV!"
    goto :MENU_DONE
)

if "!ACTION_CHOICE!"=="2" (
    set "STAGE=!TARGET_ENV!"
    set "BUILD_FLAG=--no-cache"
    goto :MENU_DONE
)

if "!ACTION_CHOICE!"=="3" (
    set "STAGE=importsql"
    goto :MENU_DONE
)

if "!ACTION_CHOICE!"=="4" (
    set "STAGE=stop"
    goto :MENU_DONE
)

if "!ACTION_CHOICE!"=="5" (
    set "STAGE=logs"
    goto :MENU_DONE
)

echo [ERROR] Invalid option.
pause
goto :ACTION_MENU

:MENU_DONE

:: ==========================================
:: COMMAND LINE ALIASES (compatible with deploy-windows.bat)
:: ==========================================

if /i "%STAGE%"=="rebuild" (
    set "STAGE=prod"
    set "BUILD_FLAG=--no-cache"
)

if /i "%ARG2%"=="--no-cache" set "BUILD_FLAG=--no-cache"
if /i "%ARG2%"=="rebuild" set "BUILD_FLAG=--no-cache"

if /i "%STAGE%"=="uat" set "TARGET_ENV=uat"
if /i "%STAGE%"=="prod" set "TARGET_ENV=prod"

:: ==========================================
:: STOP / STATUS / LOGS (only requires stack.env)
:: ==========================================

if /i "%STAGE%"=="stop" (
    if not exist "%STACK_ENV%" (
        echo [ERROR] Missing file: "%STACK_ENV%"
        goto :fail
    )
    echo Stopping GAPV4 containers...
    docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml stop
    if errorlevel 1 goto :fail
    goto :done
)

if /i "%STAGE%"=="status" (
    if not exist "%STACK_ENV%" (
        echo [ERROR] Missing file: "%STACK_ENV%"
        goto :fail
    )
    docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml ps
    if errorlevel 1 goto :fail
    goto :done
)

if /i "%STAGE%"=="logs" (
    if not exist "%STACK_ENV%" (
        echo [ERROR] Missing file: "%STACK_ENV%"
        goto :fail
    )
    if not "%ARG2%"=="" set "TARGET_ENV=%ARG2%"
    docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml logs --tail 100 app-!TARGET_ENV!
    if errorlevel 1 goto :fail
    goto :done
)

:: ==========================================
:: VERIFY REQUIRED ENV FILES
:: ==========================================

for %%F in (stack.env prod.env uat.env) do (
    if not exist "%ENV_DIR%\%%F" (
        echo [ERROR] Missing file: "%ENV_DIR%\%%F"
        echo Please create env files in "%ENV_DIR%" first ^(or set GAPV4_HOME^).
        goto :fail
    )
)

:: ==========================================
:: IMPORT SQL MODE
:: ==========================================

if /i "%STAGE%"=="importsql" goto :import_sql

:: ==========================================
:: DEPLOY MODE (PROD / UAT)
:: ==========================================

if /i not "%STAGE%"=="prod" if /i not "%STAGE%"=="uat" (
    echo Usage: !SCRIPT_NAME! [prod^|uat^|rebuild^|importsql [prod^|uat] [file.sql]^|stop^|status^|logs [prod^|uat]] [--no-cache]
    goto :fail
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

:: ==========================================
:: IMPORT SQL
:: ==========================================

:import_sql

if not "%ARG2%"=="" set "TARGET_ENV=%ARG2%"

if /i not "!TARGET_ENV!"=="prod" if /i not "!TARGET_ENV!"=="uat" (
    echo [ERROR] Target environment must be prod or uat.
    goto :fail
)

set "SQL_FILE=%ARG3%"
if "!SQL_FILE!"=="" (
    set /p "SQL_FILE=Drag and drop the .sql file here, or enter the full path: "
)
set "SQL_FILE=!SQL_FILE:"=!"

if "!SQL_FILE!"=="" (
    echo [ERROR] No SQL file specified.
    goto :fail
)

if not exist "!SQL_FILE!" (
    echo [ERROR] File not found: "!SQL_FILE!"
    goto :fail
)

:: Start DB first so we can read container env vars directly (avoids batch ! / quote parsing bugs)
echo [1/4] Starting database service (db-!TARGET_ENV!)...
docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml up -d --wait db-!TARGET_ENV!
if errorlevel 1 goto :fail

set "TARGET_DB="
for /f "usebackq delims=" %%D in (`docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml exec -T db-!TARGET_ENV! printenv MARIADB_DATABASE`) do set "TARGET_DB=%%D"

if not defined TARGET_DB (
    echo [ERROR] Could not read MARIADB_DATABASE from db-!TARGET_ENV! container.
    goto :fail
)

if not exist "%LOG_DIR%" mkdir "%LOG_DIR%" >nul 2>&1

for /f %%T in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss" 2^>nul') do set "RUN_ID=%%T"
if not defined RUN_ID set "RUN_ID=%RANDOM%-%RANDOM%"

set "SQL_LOG=%LOG_DIR%\import-!TARGET_ENV!-!RUN_ID!.log"
set "SQL_ERROR_LOG=%LOG_DIR%\import-!TARGET_ENV!-!RUN_ID!-errors.log"

echo.
echo === Import SQL to GAPV4 (!TARGET_ENV!) ===
echo   Compose service : db-!TARGET_ENV!
echo   Destination DB  : !TARGET_DB!
echo   SQL file        : !SQL_FILE!
echo   Import log      : !SQL_LOG!
echo.
echo [WARNING] Existing data in database [!TARGET_DB!] will be dropped.

set "CONFIRM="
set /p "CONFIRM=Type Y to confirm: "

if /i not "!CONFIRM!"=="Y" (
    echo SQL import cancelled.
    goto :done
)

echo [CHECK] Testing database connection and credentials...
docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml exec -T db-!TARGET_ENV! sh -c "exec mariadb -u root -p\"$MARIADB_ROOT_PASSWORD\" -e \"SELECT 1;\"" >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Cannot connect to MariaDB as root in db-!TARGET_ENV!. No database was dropped.
    goto :fail
)

echo [2/4] Recreating destination database [!TARGET_DB!]...
docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml exec -T db-!TARGET_ENV! sh -c "exec mariadb -u root -p\"$MARIADB_ROOT_PASSWORD\" -e \"DROP DATABASE IF EXISTS \`$MARIADB_DATABASE\`; CREATE DATABASE \`$MARIADB_DATABASE\` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci; GRANT ALL PRIVILEGES ON \`$MARIADB_DATABASE\`.* TO '$MARIADB_USER'@'%%'; FLUSH PRIVILEGES;\""
if errorlevel 1 goto :fail

echo [3/4] Importing SQL (--force: continue after individual SQL statement errors)...
echo     SQL errors will be recorded; connection/authentication failures remain fatal.

docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml exec -T db-!TARGET_ENV! sh -c "exec mariadb --force -u root -p\"$MARIADB_ROOT_PASSWORD\" \"$MARIADB_DATABASE\"" < "!SQL_FILE!" > "!SQL_LOG!" 2>&1
set "IMPORT_RC=!ERRORLEVEL!"

findstr /i /c:"ERROR 1045" /c:"ERROR 2002" /c:"ERROR 2003" /c:"ERROR 2005" /c:"ERROR 1049" "!SQL_LOG!" >nul
if not errorlevel 1 (
    echo [ERROR] MariaDB connection, authentication, or database-selection failure.
    echo Review: !SQL_LOG!
    goto :fail
)

findstr /i /c:"ERROR" "!SQL_LOG!" > "!SQL_ERROR_LOG!"
if errorlevel 1 (
    if exist "!SQL_ERROR_LOG!" del "!SQL_ERROR_LOG!" >nul 2>&1
    if not "!IMPORT_RC!"=="0" (
        echo [ERROR] Import process failed without a recognizable SQL statement error.
        echo Review: !SQL_LOG!
        goto :fail
    )
) else (
    echo [WARNING] SQL statement errors were found. Import continued because --force is enabled.
    echo [WARNING] Review: !SQL_ERROR_LOG!
)

if not "!IMPORT_RC!"=="0" (
    echo [WARNING] MariaDB returned exit code !IMPORT_RC!; continuing because SQL statement errors were captured.
)

echo [4/4] Checking app-!TARGET_ENV! image for migrations...
docker image inspect gapv4-app:!TARGET_ENV! >nul 2>&1
if errorlevel 1 (
    echo [INFO] Image gapv4-app:!TARGET_ENV! is not built yet.
    echo [INFO] Run Deploy !TARGET_ENV! next to build the image, run migrations, and start the app.
    goto :import_done
)

echo Running migrations...
docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml run --rm --no-deps app-!TARGET_ENV! node scripts/migrate.js deploy
if errorlevel 1 (
    echo [ERROR] Migration failed. App will not be restarted.
    echo Check the import log before retrying: !SQL_LOG!
    goto :fail
)

for /f "usebackq delims=" %%C in (`docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml ps -q app-!TARGET_ENV!`) do (
    echo Restarting app-!TARGET_ENV!...
    docker compose -p gapv4 --env-file "%STACK_ENV%" -f deploy\docker-compose.yaml restart app-!TARGET_ENV!
    if errorlevel 1 goto :fail
)

:import_done
echo.
echo Import workflow completed. Check the log:
echo   !SQL_LOG!
if exist "!SQL_ERROR_LOG!" echo   !SQL_ERROR_LOG!
goto :done

:: ==========================================
:: ERROR HANDLER
:: ==========================================

:fail
echo.
echo [FAILED] Operation stopped due to an error above.
pause
exit /b 1

:: ==========================================
:: FINISH
:: ==========================================

:done
echo %cmdcmdline% | find /i "/c" >nul
if not errorlevel 1 pause
exit /b 0
