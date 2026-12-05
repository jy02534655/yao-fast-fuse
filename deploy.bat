@echo off
REM ========================================
REM  yao_fast_fuse one-click build + deploy
REM  Usage: double-click, or run deploy.bat
REM  Flow:  build -> check -> deploy
REM  Build self-checks source; final check verifies dist hash.
REM  Stops on any failure; never deploys a bad dist.
REM ========================================

cd /d "%~dp0"

echo.
echo === yao_fast_fuse deploy ===
echo.

echo [1/3] build...
call npm.cmd run build
if errorlevel 1 (
    echo.
    echo ! build failed. Aborting deploy.
    exit /b 1
)

echo.
echo [2/3] check...
call npm.cmd run check
if errorlevel 1 (
    echo.
    echo ! check failed. Aborting deploy.
    exit /b 1
)

echo.
echo [3/3] deploy to game mod folder...
call npm.cmd run deploy
if errorlevel 1 (
    echo.
    echo ! deploy failed.
    exit /b 1
)

echo.
echo === done ===
echo Fully quit the game, then restart it to pick up the new mod.
echo.
