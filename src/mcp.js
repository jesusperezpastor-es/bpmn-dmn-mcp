/**
 * Protocolo Model Context Protocol (MCP) sobre JSON-RPC 2.0, sin dependencias.
 *
 * Implementa lo mínimo que necesita un servidor de herramientas:
 *  - initialize / notifications/initialized
 *  - ping
 *  - tools/list
 *  - tools/call
 *
 * El transporte (stdio, líneas de JSON) está en `index.js`. Aquí solo hay lógica
 * de mensajes, lo que permite probarla sin lanzar un proceso.
 *
 * @module mcp
 */

/** Versiones del protocolo que el servidor entiende, de la más reciente a la más antigua. */
export const SUPPORTED_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

/** Información del servidor que se envía en initialize. */
export const SERVER_INFO = { name: "bpmn-dmn-mcp", version: "0.4.0" };

/** Códigos de error JSON-RPC estándar. */
export const RPC_ERRORS = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
};

/**
 * Definición de una herramienta.
 * @typedef {Object} ToolDefinition
 * @property {string} name
 * @property {string} description
 * @property {object} inputSchema JSON Schema de los argumentos.
 * @property {(args: Record<string, unknown>) => unknown} handler Devuelve un objeto serializable a JSON.
 */

/**
 * Crea el manejador de mensajes para un conjunto de herramientas.
 *
 * @param {ToolDefinition[]} tools
 * @returns {(message: unknown) => Promise<object|null>}
 *   Devuelve la respuesta JSON-RPC, o null si el mensaje era una notificación.
 */
export function createMessageHandler(tools) {
  const byName = new Map(tools.map((tool) => [tool.name, tool]));

  return async function handleMessage(message) {
    // Un mensaje válido es un objeto con jsonrpc "2.0" y un método.
    if (!message || typeof message !== "object" || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
      return errorResponse(message?.id ?? null, RPC_ERRORS.INVALID_REQUEST, "Petición JSON-RPC no válida.");
    }

    const isNotification = message.id === undefined;
    const { id, method, params = {} } = message;

    // Las notificaciones no reciben respuesta (p. ej. notifications/initialized).
    if (isNotification) return null;

    switch (method) {
      case "initialize": {
        const requested = params.protocolVersion;
        const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
          ? requested
          : SUPPORTED_PROTOCOL_VERSIONS[0];
        return okResponse(id, {
          protocolVersion,
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
          instructions:
            "Herramientas para validar, revisar y evaluar modelos BPMN 2.0 y DMN. " +
            "Pasa el contenido XML completo del fichero en el argumento 'xml'.",
        });
      }

      case "ping":
        return okResponse(id, {});

      case "tools/list":
        return okResponse(id, {
          tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
        });

      case "tools/call": {
        const tool = byName.get(params.name);
        if (!tool) {
          return errorResponse(id, RPC_ERRORS.INVALID_PARAMS, `Herramienta desconocida: ${params.name}`);
        }
        try {
          const output = await tool.handler(params.arguments ?? {});
          return okResponse(id, {
            content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
            isError: false,
          });
        } catch (error) {
          // Los errores de la herramienta se devuelven como resultado con isError,
          // para que el modelo pueda leerlos y corregir la llamada.
          return okResponse(id, {
            content: [{ type: "text", text: `Error: ${error.message}` }],
            isError: true,
          });
        }
      }

      default:
        return errorResponse(id, RPC_ERRORS.METHOD_NOT_FOUND, `Método no soportado: ${method}`);
    }
  };
}

/** @returns {{jsonrpc:"2.0", id:unknown, result:unknown}} */
function okResponse(id, result) {
  return { jsonrpc: "2.0", id, result };
}

/** @returns {{jsonrpc:"2.0", id:unknown, error:{code:number, message:string}}} */
function errorResponse(id, code, message) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}
