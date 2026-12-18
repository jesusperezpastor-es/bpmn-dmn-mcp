@echo off
REM Script de setup para Windows (batch)
REM Uso: setup.bat

echo.
echo 🚀 Configurador de bpmn-dmn-mcp para Claude
echo.

REM Actualizar el PATH con las variables de entorno más recientes
for /f "tokens=*" %%i in ('reg query HKLM\System\CurrentControlSet\Control\Session Manager\Environment /v PATH ^| find "PATH"') do set "SYSTEM_PATH=%%i"
for /f "tokens=*" %%i in ('reg query HKCU\Environment /v PATH 2^>nul ^| find "PATH"') do set "USER_PATH=%%i"

setlocal enabledelayedexpansion
set PATH=!PATH!

REM Verificar que Node.js está instalado
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo ⚠️  Node.js no está en el PATH.
  echo Instalando Node.js...
  echo.
  winget install --id OpenJS.NodeJS -e --scope user --accept-source-agreements --accept-package-agreements
  if errorlevel 1 (
    echo ❌ Error al instalar Node.js
    pause
    exit /b 1
  )
  REM Actualizar el PATH después de instalar
  for /f "tokens=*" %%i in ('reg query HKLM\System\CurrentControlSet\Control\Session Manager\Environment /v PATH ^| find "PATH"') do set "SYSTEM_PATH=%%i"
  for /f "tokens=*" %%i in ('reg query HKCU\Environment /v PATH 2^>nul ^| find "PATH"') do set "USER_PATH=%%i"
  set PATH=!SYSTEM_PATH:~29!!USER_PATH:~29!;!PATH!
)

REM Ejecutar el script de setup
echo.
node setup-claude.js
if errorlevel 1 (
  echo.
  echo ❌ Error durante el setup
  pause
  exit /b 1
)

echo.
echo ✅ Setup completado
echo.
pause
