#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import readline from 'readline';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function question(prompt) {
  return new Promise((resolve) => {
    rl.question(prompt, resolve);
  });
}

function getConfigPath() {
  const platform = os.platform();
  const homeDir = os.homedir();

  switch (platform) {
    case 'win32':
      return path.join(process.env.APPDATA || homeDir, 'Claude', 'claude_desktop_config.json');
    case 'darwin':
      return path.join(homeDir, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
    case 'linux':
      return path.join(homeDir, '.config', 'Claude', 'claude_desktop_config.json');
    default:
      throw new Error(`Sistema operativo no soportado: ${platform}`);
  }
}

function formatPathForOS(filepath) {
  const platform = os.platform();
  if (platform === 'win32') {
    return filepath.replace(/\\/g, '\\\\');
  }
  return filepath;
}

async function setupClaude() {
  console.log('\n🚀 Configurador de bpmn-dmn-mcp para Claude\n');

  const configPath = getConfigPath();
  const serverPath = formatPathForOS(path.join(__dirname, 'src', 'index.js'));
  const configDir = path.dirname(configPath);

  console.log(`📍 Ruta del servidor: ${serverPath}\n`);

  // Crear directorio si no existe
  if (!fs.existsSync(configDir)) {
    console.log(`📁 Creando directorio: ${configDir}`);
    try {
      fs.mkdirSync(configDir, { recursive: true });
    } catch (err) {
      console.log(`❌ Error al crear directorio: ${err.message}\n`);
      rl.close();
      process.exit(1);
    }
  }

  // Leer o crear la configuración
  let config;
  if (fs.existsSync(configPath)) {
    console.log(`📍 Configuración encontrada: ${configPath}\n`);
    try {
      const content = fs.readFileSync(configPath, 'utf8');
      config = JSON.parse(content);
    } catch (err) {
      console.log('❌ Error al leer la configuración de Claude:');
      console.log(`   ${err.message}\n`);
      rl.close();
      process.exit(1);
    }
  } else {
    console.log(`📁 Creando nueva configuración de Claude Desktop\n`);
    config = { mcpServers: {} };
  }

  // Asegurarse de que existe la clave mcpServers
  if (!config.mcpServers) {
    config.mcpServers = {};
  }

  // Verificar si ya existe
  if (config.mcpServers['bpmn-dmn']) {
    console.log('✅ El servidor bpmn-dmn ya está registrado.\n');
    console.log('   Configuración actual:');
    console.log(`   ${JSON.stringify(config.mcpServers['bpmn-dmn'], null, 2)}\n`);

    const override = await question('¿Deseas actualizar la configuración? (s/n): ');
    if (override.toLowerCase() !== 's') {
      console.log('Cancelado.\n');
      rl.close();
      process.exit(0);
    }
  }

  // Preparar la nueva entrada
  config.mcpServers['bpmn-dmn'] = {
    command: 'node',
    args: [serverPath],
  };

  // Hacer backup si el archivo ya existe
  if (fs.existsSync(configPath)) {
    const backupPath = `${configPath}.backup`;
    if (!fs.existsSync(backupPath)) {
      try {
        fs.copyFileSync(configPath, backupPath);
        console.log(`💾 Backup guardado en: ${backupPath}\n`);
      } catch (err) {
        console.log(`⚠️  No se pudo crear backup: ${err.message}\n`);
      }
    }
  }

  // Escribir la configuración actualizada
  try {
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
    console.log('✅ Servidor MCP registrado correctamente.\n');
  } catch (err) {
    console.log('❌ Error al escribir la configuración de Claude:');
    console.log(`   ${err.message}\n`);
    rl.close();
    process.exit(1);
  }

  // Instrucciones finales
  console.log('📋 Próximos pasos:\n');
  console.log('1. ⏹️  Cierra Claude Desktop completamente (desde la bandeja del sistema).');
  console.log('2. 🔄 Reabre Claude Desktop.');
  console.log('3. ✨ Las herramientas de bpmn-dmn aparecerán en el chat.\n');
  console.log('💡 Prueba con:\n');
  console.log('   "Adjunta un fichero .bpmn y valídalo con la herramienta validate_bpmn"\n');

  rl.close();
}

setupClaude().catch((err) => {
  console.error('❌ Error:', err.message);
  rl.close();
  process.exit(1);
});
