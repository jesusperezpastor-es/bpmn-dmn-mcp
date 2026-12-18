/**
 * Linter de buenas prácticas para modelos BPMN.
 *
 * A diferencia de `validateBpmn` (integridad), aquí se revisa la calidad del modelo:
 * nombres, condiciones de las bifurcaciones, alcanzabilidad y callejones sin salida.
 * Cada regla tiene un identificador estable (BPM-Lxxx) para poder desactivarla.
 *
 * @module lint
 */

import { loadBpmn, EVENT_TAGS, TASK_TAGS, GATEWAY_TAGS, groupBy } from "./bpmn.js";
import { XmlSyntaxError } from "./xml.js";
import { BpmnError } from "./bpmn.js";

/**
 * Definición de una regla de lint.
 * @typedef {Object} LintRule
 * @property {string} id Identificador estable, p. ej. "BPM-L001".
 * @property {"error"|"warning"} severity
 * @property {string} title Resumen corto de la regla.
 * @property {string} description Qué comprueba y por qué importa.
 */

/** Catálogo de reglas, en el orden en que se ejecutan. */
export const LINT_RULES = [
  {
    id: "BPM-L001",
    severity: "warning",
    title: "Tarea sin nombre",
    description: "Las actividades deben describir la acción en lenguaje de negocio (p. ej. «Revisar contrato»).",
  },
  {
    id: "BPM-L002",
    severity: "warning",
    title: "Evento sin nombre",
    description: "Los eventos deben indicar qué ha ocurrido (p. ej. «Pedido recibido»).",
  },
  {
    id: "BPM-L003",
    severity: "warning",
    title: "Pasarela con varias salidas sin nombre",
    description: "Una bifurcación debe nombrar la pregunta que decide el camino (p. ej. «¿Importe > 1.000?»).",
  },
  {
    id: "BPM-L004",
    severity: "warning",
    title: "Flujo sin condición en una bifurcación",
    description:
      "Las salidas de una pasarela exclusiva o inclusiva necesitan conditionExpression, salvo la salida por defecto.",
  },
  {
    id: "BPM-L005",
    severity: "warning",
    title: "Nodo inalcanzable",
    description: "Un nodo que no se alcanza desde ningún evento de inicio nunca se ejecutará.",
  },
  {
    id: "BPM-L006",
    severity: "warning",
    title: "Callejón sin salida",
    description: "Un nodo que no es de fin y no tiene salidas deja el proceso colgado.",
  },
  {
    id: "BPM-L007",
    severity: "error",
    title: "Evento de fin con salidas",
    description: "Un endEvent no puede tener flujos de salida.",
  },
  {
    id: "BPM-L008",
    severity: "error",
    title: "Evento de inicio con entradas",
    description: "Un startEvent no puede tener flujos de entrada.",
  },
  {
    id: "BPM-L009",
    severity: "warning",
    title: "Proceso sin evento de fin",
    description: "Todo proceso debería tener al menos un evento de fin.",
  },
  {
    id: "BPM-L010",
    severity: "warning",
    title: "Flujos duplicados",
    description: "Dos flujos con el mismo origen y destino suelen ser un error de copia.",
  },
  {
    id: "BPM-L011",
    severity: "warning",
    title: "Proceso sin evento de inicio",
    description: "Un proceso con actividades pero sin startEvent no puede arrancarse de forma explícita.",
  },
];

/**
 * Resultado de una pasada de lint.
 * @typedef {Object} LintResult
 * @property {boolean} valid false solo si el XML o la raíz no se pueden leer.
 * @property {Array<{rule:string, severity:string, elementId?:string, message:string}>} findings
 * @property {{errors:number, warnings:number, rulesRun:number}} summary
 */

/**
 * Ejecuta las reglas de lint sobre un modelo BPMN.
 *
 * @param {string} xml Contenido del fichero .bpmn.
 * @param {{disable?: string[]}} [options] Identificadores de reglas que no se ejecutan.
 * @returns {LintResult}
 */
export function lintBpmn(xml, options = {}) {
  const disabled = new Set(options.disable ?? []);
  const unknown = [...disabled].filter((id) => !LINT_RULES.some((r) => r.id === id));
  if (unknown.length > 0) {
    throw new Error(`Reglas desconocidas en "disable": ${unknown.join(", ")}`);
  }

  /** @type {LintResult["findings"]} */
  const findings = [];

  let index;
  try {
    index = loadBpmn(xml);
  } catch (error) {
    const message =
      error instanceof XmlSyntaxError
        ? `XML mal formado: ${error.message}`
        : error instanceof BpmnError
          ? error.message
          : String(error.message);
    findings.push({ rule: "BPM-L000", severity: "error", message });
    return { valid: false, findings, summary: { errors: 1, warnings: 0, rulesRun: 0 } };
  }

  // Adyacencia calculada desde los flujos, no desde incoming/outgoing,
  // para que el lint funcione aunque esos atributos estén mal.
  const outgoing = groupBy([...index.flows.values()], (f) => f.sourceRef);
  const incoming = groupBy([...index.flows.values()], (f) => f.targetRef);
  const nodes = [...index.nodes.values()];
  const outOf = (node) => outgoing.get(node.id) ?? [];
  const inOf = (node) => incoming.get(node.id) ?? [];

  /** @type {Record<string, (add: (elementId: string|undefined, message: string) => void) => void>} */
  const checks = {
    "BPM-L001": (add) => {
      for (const n of nodes) {
        if (TASK_TAGS.has(n.tag) && n.name.trim() === "") add(n.id, `La actividad "${n.id}" no tiene nombre.`);
      }
    },
    "BPM-L002": (add) => {
      for (const n of nodes) {
        if (EVENT_TAGS.has(n.tag) && n.name.trim() === "") add(n.id, `El evento "${n.id}" no tiene nombre.`);
      }
    },
    "BPM-L003": (add) => {
      for (const n of nodes) {
        if (GATEWAY_TAGS.has(n.tag) && outOf(n).length > 1 && n.name.trim() === "") {
          add(n.id, `La pasarela "${n.id}" tiene ${outOf(n).length} salidas y no tiene nombre.`);
        }
      }
    },
    "BPM-L004": (add) => {
      for (const n of nodes) {
        if (n.tag !== "exclusiveGateway" && n.tag !== "inclusiveGateway") continue;
        const defaultFlow = n.element.attributes.default;
        if (outOf(n).length <= 1) continue;
        for (const flow of outOf(n)) {
          if (flow.id !== defaultFlow && !flow.hasCondition) {
            add(flow.id, `El flujo "${flow.id}" sale de la pasarela "${n.id}" sin conditionExpression.`);
          }
        }
      }
    },
    "BPM-L005": (add) => {
      for (const reachable of unreachableNodes(index, outOf)) {
        add(reachable.id, `El nodo "${reachable.id}" no es alcanzable desde ningún evento de inicio.`);
      }
    },
    "BPM-L006": (add) => {
      for (const n of nodes) {
        if (n.tag !== "endEvent" && outOf(n).length === 0) {
          add(n.id, `El nodo "${n.id}" no tiene salidas y no es un evento de fin.`);
        }
      }
    },
    "BPM-L007": (add) => {
      for (const n of nodes) {
        if (n.tag === "endEvent" && outOf(n).length > 0) {
          add(n.id, `El evento de fin "${n.id}" tiene flujos de salida.`);
        }
      }
    },
    "BPM-L008": (add) => {
      for (const n of nodes) {
        if (n.tag === "startEvent" && inOf(n).length > 0) {
          add(n.id, `El evento de inicio "${n.id}" tiene flujos de entrada.`);
        }
      }
    },
    "BPM-L009": (add) => {
      const byProcess = groupBy(nodes, (n) => n.processId);
      for (const process of index.processes) {
        const members = byProcess.get(process.id) ?? [];
        if (members.length > 0 && !members.some((n) => n.tag === "endEvent")) {
          add(process.id ?? undefined, `El proceso "${process.id}" no tiene ningún evento de fin.`);
        }
      }
    },
    "BPM-L010": (add) => {
      const seen = new Map();
      for (const flow of index.flows.values()) {
        const key = `${flow.sourceRef}->${flow.targetRef}`;
        if (seen.has(key)) {
          add(flow.id, `Los flujos "${seen.get(key)}" y "${flow.id}" conectan los mismos nodos.`);
        } else {
          seen.set(key, flow.id);
        }
      }
    },
    "BPM-L011": (add) => {
      const byProcess = groupBy(nodes, (n) => n.processId);
      for (const process of index.processes) {
        const members = byProcess.get(process.id) ?? [];
        if (members.length > 0 && !members.some((n) => n.tag === "startEvent")) {
          add(process.id ?? undefined, `El proceso "${process.id}" no tiene ningún evento de inicio.`);
        }
      }
    },
  };

  let rulesRun = 0;
  for (const rule of LINT_RULES) {
    if (disabled.has(rule.id)) continue;
    rulesRun++;
    checks[rule.id]((elementId, message) => {
      findings.push({ rule: rule.id, severity: rule.severity, elementId, message });
    });
  }

  const errors = findings.filter((f) => f.severity === "error").length;
  const warnings = findings.length - errors;
  return { valid: errors === 0, findings, summary: { errors, warnings, rulesRun } };
}

/**
 * Nodos de un proceso que no se alcanzan desde sus eventos de inicio.
 * Los eventos de límite (boundaryEvent) también cuentan como origen, porque
 * se activan con la actividad que tienen adjunta.
 * @param {import('./bpmn.js').BpmnIndex} index
 * @param {(node: import('./bpmn.js').BpmnNode) => import('./bpmn.js').BpmnFlow[]} outOf
 * @returns {import('./bpmn.js').BpmnNode[]}
 */
function unreachableNodes(index, outOf) {
  const result = [];
  const nodesByProcess = groupBy([...index.nodes.values()], (n) => n.processId);
  for (const [processId, members] of nodesByProcess) {
    if (processId === null) continue;
    const roots = members.filter((n) => n.tag === "startEvent" || n.tag === "boundaryEvent");
    if (roots.length === 0) continue; // BPM-L011 ya avisa de este caso.

    const reached = new Set();
    const queue = roots.map((n) => n.id);
    while (queue.length > 0) {
      const id = queue.shift();
      if (reached.has(id)) continue;
      reached.add(id);
      const node = index.nodes.get(id);
      if (!node) continue;
      for (const flow of outOf(node)) queue.push(flow.targetRef);
    }
    for (const n of members) if (!reached.has(n.id)) result.push(n);
  }
  return result;
}
