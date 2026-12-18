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

async function removeClaude() {
  console.log('\n🗑️  Removedor de bpmn-dmn-mcp desde Claude\n');

  const configPath = getConfigPath();

  console.log(`📍 Configuración de Claude: ${configPath}\n`);

  // Verificar si el archivo existe
  if (!fs.existsSync(configPath)) {
    console.log('⚠️  No se encontró el archivo de configuración de Claude Desktop.\n');
    rl.close();
    process.exit(0);
  }

  // Leer la configuración actual
  let config;
  try {
    const content = fs.readFileSync(configPath, 'utf8');
    config = JSON.parse(content);
  } catch (err) {
    console.log('❌ Error al leer la configuración de Claude:');
    console.log(`   ${err.message}\n`);
    rl.close();
    process.exit(1);
  }

  // Verificar si existe
  if (!config.mcpServers || !config.mcpServers['bpmn-dmn']) {
    console.log('ℹ️  El servidor bpmn-dmn no está registrado en Claude.\n');
    rl.close();
    process.exit(0);
  }

  console.log('⚠️  Esto eliminará el servidor bpmn-dmn de Claude Desktop.\n');
  const confirm = await question('¿Estás seguro? (s/n): ');

  if (confirm.toLowerCase() !== 's') {
    console.log('Cancelado.\n');
    rl.close();
    process.exit(0);
  }

  // Eliminar la entrada
  delete config.mcpServers['bpmn-dmn'];

  // Si no quedan servidores, opcionalmente eliminar la clave
  if (Object.keys(config.mcpServers).length === 0) {
    delete config.mcpServers;
  }

  // Escribir la configuración actualizada
  try {
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
    console.log('✅ Servidor MCP removido correctamente.\n');
  } catch (err) {
    console.log('❌ Error al escribir la configuración de Claude:');
    console.log(`   ${err.message}\n`);
    rl.close();
    process.exit(1);
  }

  console.log('📋 Próximos pasos:\n');
  console.log('1. ⏹️  Cierra Claude Desktop completamente (desde la bandeja del sistema).');
  console.log('2. 🔄 Reabre Claude Desktop.\n');

  rl.close();
}

removeClaude().catch((err) => {
  console.error('❌ Error:', err.message);
  rl.close();
  process.exit(1);
});
