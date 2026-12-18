@echo off
REM Script para instalar bpmn-dmn-mcp en Claude Code (Windows)

cls
echo.
echo 🚀 Instalando bpmn-dmn-mcp en Claude Code
echo.

REM Obtener el directorio del script
set SCRIPT_DIR=%~dp0

echo 📍 Directorio del proyecto: %SCRIPT_DIR%
echo.

REM Verificar que Node.js está disponible
where node >nul 2>nul
if errorlevel 1 (
  echo ❌ Node.js no está instalado
  echo    Descárgalo desde https://nodejs.org
  pause
  exit /b 1
)

for /f "tokens=*" %%i in ('node -v') do set NODE_VERSION=%%i
echo ✅ Node.js %NODE_VERSION% encontrado
echo.

REM Verificar que Claude Code está disponible
where claude >nul 2>nul
if errorlevel 1 (
  echo ❌ Claude Code no está instalado
  echo    Instálalo desde https://claude.ai
  pause
  exit /b 1
)

echo ✅ Claude Code encontrado
echo.

REM Registrar el MCP
echo 📝 Registrando MCP en Claude Code...
echo.

set SERVER_PATH=%SCRIPT_DIR:~0,-1%\src\index.js
claude mcp add bpmn-dmn -- node "%SERVER_PATH%"

if errorlevel 1 (
  echo.
  echo ❌ Error al registrar el MCP
  pause
  exit /b 1
)

echo.
echo ✅ ¡Instalación completada!
echo.
echo 📋 Próximos pasos:
echo    1. Recarga la extensión de Claude Code en VS Code
echo    2. Abre un chat nuevo
echo    3. Las herramientas de bpmn-dmn aparecerán automáticamente
echo.
echo 💡 Verifica la instalación con: claude mcp list
echo.
pause
