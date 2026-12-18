#!/bin/bash
# Script para instalar bpmn-dmn-mcp en Claude Code

set -e

echo ""
echo "🚀 Instalando bpmn-dmn-mcp en Claude Code"
echo ""

# Detectar el directorio actual
CURRENT_DIR="$(pwd)"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "📍 Directorio del proyecto: $SCRIPT_DIR"

# Verificar que Node.js está disponible
if ! command -v node &> /dev/null; then
    echo "❌ Node.js no está instalado"
    echo "   Descárgalo desde https://nodejs.org"
    exit 1
fi

NODE_VERSION=$(node -v)
echo "✅ Node.js $NODE_VERSION encontrado"
echo ""

# Verificar que Claude Code está instalado
if ! command -v claude &> /dev/null; then
    echo "❌ Claude Code no está instalado"
    echo "   Instálalo desde https://claude.ai"
    exit 1
fi

echo "✅ Claude Code encontrado"
echo ""

# Registrar el MCP
echo "📝 Registrando MCP en Claude Code..."
echo ""

claude mcp add bpmn-dmn -- node "$SCRIPT_DIR/src/index.js"

echo ""
echo "✅ ¡Instalación completada!"
echo ""
echo "📋 Próximos pasos:"
echo "   1. Recarga la extensión de Claude Code en VS Code"
echo "   2. Abre un chat nuevo"
echo "   3. Las herramientas de bpmn-dmn aparecerán automáticamente"
echo ""
echo "💡 Verifica la instalación con: claude mcp list"
echo ""
