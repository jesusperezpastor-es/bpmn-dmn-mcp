/**
 * Pruebas del protocolo MCP: mensajes JSON-RPC, herramientas y el proceso por stdio.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createMessageHandler, SUPPORTED_PROTOCOL_VERSIONS, RPC_ERRORS } from "../src/mcp.js";
import { TOOLS } from "../src/tools.js";

const example = (name) => readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");
const handle = createMessageHandler(TOOLS);
const SERVER_PATH = fileURLToPath(new URL("../src/index.js", import.meta.url));

test("initialize devuelve la versión pedida si es soportada", async () => {
  const response = await handle({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1" } },
  });
  assert.equal(response.id, 1);
  assert.equal(response.result.protocolVersion, "2024-11-05");
  assert.deepEqual(response.result.capabilities, { tools: {} });
  assert.equal(response.result.serverInfo.name, "bpmn-dmn-mcp");
});

test("initialize con una versión no soportada devuelve la más reciente", async () => {
  const response = await handle({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } });
  assert.equal(response.result.protocolVersion, SUPPORTED_PROTOCOL_VERSIONS[0]);
});

test("las notificaciones no reciben respuesta", async () => {
  assert.equal(await handle({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
});

test("ping responde vacío", async () => {
  const response = await handle({ jsonrpc: "2.0", id: 3, method: "ping" });
  assert.deepEqual(response.result, {});
});

test("tools/list enumera las siete herramientas con su esquema", async () => {
  const response = await handle({ jsonrpc: "2.0", id: 4, method: "tools/list" });
  const names = response.result.tools.map((t) => t.name).sort();
  assert.deepEqual(names, [
    "evaluate_dmn",
    "lint_bpmn",
    "score_bpmn",
    "score_dmn",
    "summarize_process",
    "validate_bpmn",
    "validate_dmn",
  ]);
  for (const tool of response.result.tools) {
    assert.equal(tool.inputSchema.type, "object");
    assert.ok(tool.description.length > 20);
  }
});

test("tools/call ejecuta validate_bpmn y devuelve JSON en texto", async () => {
  const response = await handle({
    jsonrpc: "2.0",
    id: 5,
    method: "tools/call",
    params: { name: "validate_bpmn", arguments: { xml: example("aprobacion-contratos.bpmn") } },
  });
  assert.equal(response.result.isError, false);
  assert.equal(response.result.content[0].type, "text");
  const parsed = JSON.parse(response.result.content[0].text);
  assert.equal(parsed.valid, true);
});

test("tools/call con argumentos inválidos devuelve isError, no un error JSON-RPC", async () => {
  const response = await handle({
    jsonrpc: "2.0",
    id: 6,
    method: "tools/call",
    params: { name: "validate_bpmn", arguments: { xml: "" } },
  });
  assert.equal(response.result.isError, true);
  assert.match(response.result.content[0].text, /obligatorio/);
});

test("tools/call evalúa una decisión DMN", async () => {
  const response = await handle({
    jsonrpc: "2.0",
    id: 7,
    method: "tools/call",
    params: {
      name: "evaluate_dmn",
      arguments: { xml: example("descuentos.dmn"), inputs: { "Tipo cliente": "VIP", Importe: 1200 } },
    },
  });
  const parsed = JSON.parse(response.result.content[0].text);
  assert.deepEqual(parsed.result, { Descuento: 15 });
});

test("tools/call con una herramienta desconocida devuelve INVALID_PARAMS", async () => {
  const response = await handle({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "nope" } });
  assert.equal(response.error.code, RPC_ERRORS.INVALID_PARAMS);
});

test("un método desconocido devuelve METHOD_NOT_FOUND", async () => {
  const response = await handle({ jsonrpc: "2.0", id: 9, method: "resources/list" });
  assert.equal(response.error.code, RPC_ERRORS.METHOD_NOT_FOUND);
});

test("un mensaje que no es JSON-RPC 2.0 devuelve INVALID_REQUEST", async () => {
  const response = await handle({ id: 10, method: "ping" });
  assert.equal(response.error.code, RPC_ERRORS.INVALID_REQUEST);
  assert.equal(response.id, 10);
});

test("el servidor por stdio responde a una sesión completa", async () => {
  const child = spawn(process.execPath, [SERVER_PATH], { stdio: ["pipe", "pipe", "pipe"] });
  let stdout = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));

  const requests = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
  ];
  child.stdin.write(requests.map((r) => JSON.stringify(r)).join("\n") + "\n");
  child.stdin.write("esto no es json\n");
  child.stdin.end();

  await new Promise((resolve) => child.on("close", resolve));

  // Las respuestas llegan en el orden en que termina cada petición, así que las buscamos por id.
  const lines = stdout.trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 3, "initialize, tools/list y el error de parseo");
  const byId = new Map(lines.map((l) => [l.id, l]));
  assert.equal(byId.get(1).result.protocolVersion, "2025-06-18");
  assert.equal(byId.get(2).result.tools.length, 7);
  assert.equal(byId.get(null).error.code, -32700);
});
