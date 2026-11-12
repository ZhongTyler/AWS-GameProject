@echo off
setlocal
cd /d "%~dp0..\.."
node assets/workbench/scripts/asset-atlas.mjs . --open
if errorlevel 1 pause
endlocal
