/**
 * Herramientas que expone el servidor MCP.
 *
 * Cada herramienta tiene:
 *  - un nombre estable (snake_case),
 *  - una descripción que el modelo usa para decidir cuándo llamarla,
 *  - un JSON Schema con sus argumentos,
 *  - un manejador que devuelve un objeto serializable.
 *
 * @module tools
 */

import { validateBpmn, loadBpmn } from "./bpmn.js";
import { lintBpmn, LINT_RULES } from "./lint.js";
import { summarizeBpmn } from "./summarize.js";
import { validateDmn, evaluateDmn } from "./dmn.js";
import { scoreBpmn, scoreDmn } from "./score.js";

/**
 * Comprueba que un argumento sea una cadena no vacía.
 * @param {unknown} value
 * @param {string} name
 * @returns {string}
 */
function requireString(value, name) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`El argumento "${name}" es obligatorio y debe ser texto no vacío.`);
  }
  return value;
}

/** Esquema común: el contenido XML completo del fichero. */
const XML_PROPERTY = {
  type: "string",
  description: "Contenido completo del fichero (XML), tal cual.",
};

/** @type {import('./mcp.js').ToolDefinition[]} */
export const TOOLS = [
  {
    name: "validate_bpmn",
    description:
      "Valida la estructura de un modelo BPMN 2.0: XML bien formado, identificadores únicos, " +
      "flujos con origen y destino existentes y diagrama coherente. Devuelve errores y avisos.",
    inputSchema: {
      type: "object",
      properties: { xml: XML_PROPERTY },
      required: ["xml"],
      additionalProperties: false,
    },
    handler: ({ xml }) => validateBpmn(requireString(xml, "xml")),
  },

  {
    name: "lint_bpmn",
    description:
      "Revisa las buenas prácticas de un modelo BPMN: nombres de tareas y eventos, condiciones " +
      "en las bifurcaciones, nodos inalcanzables, callejones sin salida y eventos mal conectados. " +
      "Cada aviso lleva una regla (BPM-Lxxx) que puede desactivarse con 'disable'.",
    inputSchema: {
      type: "object",
      properties: {
        xml: XML_PROPERTY,
        disable: {
          type: "array",
          items: { type: "string", enum: LINT_RULES.map((r) => r.id) },
          description: "Identificadores de reglas que no se deben ejecutar.",
        },
      },
      required: ["xml"],
      additionalProperties: false,
    },
    handler: ({ xml, disable }) => {
      if (disable !== undefined && !Array.isArray(disable)) {
        throw new Error('El argumento "disable" debe ser una lista de identificadores de regla.');
      }
      return lintBpmn(requireString(xml, "xml"), { disable: disable ?? [] });
    },
  },

  {
    name: "validate_dmn",
    description:
      "Valida una tabla de decisión DMN: estructura, políticas de acierto, solapamientos entre " +
      "reglas (incompatibles con UNIQUE) y, si se indican los valores posibles de cada entrada en " +
      "'domains', combinaciones sin regla (huecos).",
    inputSchema: {
      type: "object",
      properties: {
        xml: XML_PROPERTY,
        domains: {
          type: "object",
          description:
            "Valores posibles de cada entrada, por nombre de columna. Ejemplo: " +
            '{"Tipo cliente": ["VIP", "Estándar"], "Importe": [500, 1500]}. Permite detectar huecos.',
          additionalProperties: {
            type: "array",
            items: { type: ["string", "number", "boolean"] },
          },
        },
      },
      required: ["xml"],
      additionalProperties: false,
    },
    handler: ({ xml, domains }) => {
      if (domains !== undefined && (domains === null || typeof domains !== "object" || Array.isArray(domains))) {
        throw new Error('El argumento "domains" debe ser un objeto que asocia cada entrada a una lista de valores.');
      }
      return validateDmn(requireString(xml, "xml"), { domains: domains ?? {} });
    },
  },

  {
    name: "evaluate_dmn",
    description:
      "Evalúa una decisión DMN con valores de entrada concretos y devuelve el resultado según " +
      "la política de acierto de la tabla, junto con las reglas que coincidieron.",
    inputSchema: {
      type: "object",
      properties: {
        xml: XML_PROPERTY,
        inputs: {
          type: "object",
          description: 'Valores de entrada por nombre de columna. Ejemplo: {"Tipo cliente": "VIP", "Importe": 1200}.',
        },
        decisionId: {
          type: "string",
          description: "Id de la decisión a evaluar, si el documento tiene varias.",
        },
      },
      required: ["xml", "inputs"],
      additionalProperties: false,
    },
    handler: ({ xml, inputs, decisionId }) => {
      if (inputs === null || typeof inputs !== "object" || Array.isArray(inputs)) {
        throw new Error('El argumento "inputs" debe ser un objeto con los valores de entrada.');
      }
      return evaluateDmn(requireString(xml, "xml"), inputs, { decisionId });
    },
  },

  {
    name: "summarize_process",
    description:
      "Resume un proceso BPMN: participantes, carriles, número de eventos, tareas y pasarelas, " +
      "decisiones DMN invocadas y los caminos posibles desde el inicio hasta el fin. Incluye un " +
      "resumen en Markdown listo para leer.",
    inputSchema: {
      type: "object",
      properties: { xml: XML_PROPERTY },
      required: ["xml"],
      additionalProperties: false,
    },
    handler: ({ xml }) => {
      // Comprobamos antes que el modelo se puede leer, para devolver un error claro.
      loadBpmn(requireString(xml, "xml"));
      return summarizeBpmn(xml);
    },
  },

  {
    name: "score_bpmn",
    description:
      "Calcula un score 0-100 para un modelo BPMN basado en buenas prácticas (estructura y diagrama, " +
      "nombres, lógica, documentación). Devuelve el score, categorías detalladas y recomendaciones específicas " +
      "para mejorar hasta 100.",
    inputSchema: {
      type: "object",
      properties: { xml: XML_PROPERTY },
      required: ["xml"],
      additionalProperties: false,
    },
    handler: ({ xml }) => scoreBpmn(requireString(xml, "xml")),
  },

  {
    name: "score_dmn",
    description:
      "Calcula un score 0-100 para una tabla DMN basado en estructura, calidad, política de decisión " +
      "y completitud. Devuelve el score, análisis por categoría y recomendaciones para mejorarlo.",
    inputSchema: {
      type: "object",
      properties: {
        xml: XML_PROPERTY,
        domains: {
          type: "object",
          description:
            "Valores posibles de cada entrada (opcional). Permite verificar huecos. " +
            'Ejemplo: {"Tipo cliente": ["VIP", "Estándar"], "Importe": [500, 1500]}',
          additionalProperties: {
            type: "array",
            items: { type: ["string", "number", "boolean"] },
          },
        },
      },
      required: ["xml"],
      additionalProperties: false,
    },
    handler: ({ xml, domains }) => {
      if (domains !== undefined && (domains === null || typeof domains !== "object" || Array.isArray(domains))) {
        throw new Error('El argumento "domains" debe ser un objeto que asocia cada entrada a una lista de valores.');
      }
      return scoreDmn(requireString(xml, "xml"), domains ?? {});
    },
  },
];
