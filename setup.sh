#!/bin/bash

# Script de setup para macOS/Linux
# Uso: ./setup.sh o bash setup.sh

echo ""
echo "🚀 Configurador de bpmn-dmn-mcp para Claude"
echo ""

# Verificar que Node.js está instalado
if ! command -v node &> /dev/null; then
  echo "⚠️  Node.js no está instalado."
  echo ""
  echo "Opciones para instalar:"
  echo ""
  echo "macOS (con Homebrew):"
  echo "  brew install node"
  echo ""
  echo "Linux (Ubuntu/Debian):"
  echo "  sudo apt-get install nodejs npm"
  echo ""
  echo "Descargar desde: https://nodejs.org"
  echo ""
  exit 1
fi

# Verificar versión de Node.js
NODE_VERSION=$(node -v)
echo "✅ Node.js encontrado: $NODE_VERSION"
echo ""

# Ejecutar el script de setup
node setup-claude.js
EXIT_CODE=$?

if [ $EXIT_CODE -ne 0 ]; then
  echo ""
  echo "❌ Error durante el setup"
  exit 1
fi

echo ""
echo "✅ Setup completado"
echo ""
