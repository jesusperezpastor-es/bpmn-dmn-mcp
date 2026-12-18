#!/usr/bin/env node
/**
 * Punto de entrada del servidor MCP por stdio.
 *
 * Lee una petición JSON-RPC por línea desde stdin y escribe la respuesta, también
 * en una línea, en stdout. Los mensajes de diagnóstico van a stderr, porque stdout
 * es el canal del protocolo.
 *
 * Uso: `node src/index.js` (lo lanza Claude Desktop o Claude Code automáticamente).
 *
 * @module index
 */

import { createInterface } from "node:readline";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createMessageHandler, RPC_ERRORS, SERVER_INFO } from "./mcp.js";
import { TOOLS } from "./tools.js";

/**
 * Arranca el servidor sobre los flujos indicados.
 * @param {{input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream, log?: (msg: string) => void}} [streams]
 * @returns {import('node:readline').Interface} La interfaz de lectura, para poder cerrarla.
 */
export function startStdioServer({
  input = process.stdin,
  output = process.stdout,
  log = (msg) => process.stderr.write(`${msg}\n`),
} = {}) {
  const handleMessage = createMessageHandler(TOOLS);
  const rl = createInterface({ input, crlfDelay: Infinity });

  const send = (response) => output.write(`${JSON.stringify(response)}\n`);

  rl.on("line", async (line) => {
    if (line.trim() === "") return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      send({ jsonrpc: "2.0", id: null, error: { code: RPC_ERRORS.PARSE_ERROR, message: "JSON no válido." } });
      return;
    }
    const response = await handleMessage(message);
    if (response) send(response);
  });

  log(`${SERVER_INFO.name} ${SERVER_INFO.version} listo (stdio)`);
  return rl;
}

// Arranca solo si el fichero se ejecuta directamente, no al importarlo desde las pruebas.
const isMain = (() => {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) startStdioServer();
