/**
 * Resumen legible de un proceso BPMN: qué contiene, quién participa y por qué caminos
 * puede terminar la ejecución.
 *
 * Pensado para que un asistente de IA (o una persona) entienda un modelo de un vistazo
 * sin tener que leer el XML.
 *
 * @module summarize
 */

import { loadBpmn, EVENT_TAGS, TASK_TAGS, GATEWAY_TAGS, groupBy } from "./bpmn.js";

/** Límites por defecto para evitar explosiones combinatorias en modelos grandes. */
export const DEFAULT_LIMITS = { maxPaths: 20, maxDepth: 60 };

/**
 * Resumen de un proceso.
 * @typedef {Object} ProcessSummary
 * @property {string|null} id
 * @property {string} name
 * @property {boolean} isExecutable
 * @property {{events:number, startEvents:number, endEvents:number, tasks:number, gateways:number}} counts
 * @property {Record<string, number>} byTag Número de elementos por tipo (p. ej. {userTask: 2}).
 * @property {string[]} lanes Nombres de los carriles que contienen nodos de este proceso.
 * @property {string[]} businessRules Decisiones DMN invocadas desde businessRuleTask.
 * @property {{paths: string[][], total: number, truncated: boolean, hasLoops: boolean}} paths
 */

/**
 * Resume un modelo BPMN.
 *
 * @param {string} xml
 * @param {{maxPaths?: number, maxDepth?: number}} [limits]
 * @returns {{processes: ProcessSummary[], participants: string[], markdown: string}}
 * @throws {Error} Si el XML no es un modelo BPMN legible.
 */
export function summarizeBpmn(xml, limits = {}) {
  const { maxPaths, maxDepth } = { ...DEFAULT_LIMITS, ...limits };
  const index = loadBpmn(xml);
  const nodes = [...index.nodes.values()];
  const outgoing = groupBy([...index.flows.values()], (f) => f.sourceRef);
  const byProcess = groupBy(nodes, (n) => n.processId);

  /** @type {ProcessSummary[]} */
  const processes = index.processes.map((process) => {
    const members = byProcess.get(process.id) ?? [];

    const byTag = {};
    for (const n of members) byTag[n.tag] = (byTag[n.tag] ?? 0) + 1;

    const lanes = index.lanes
      .filter((lane) => lane.nodeIds.some((id) => members.some((n) => n.id === id)))
      .map((lane) => lane.name || lane.id || "(carril sin nombre)");

    const businessRules = members
      .filter((n) => n.tag === "businessRuleTask")
      .map((n) => n.element.attributes.decisionRef)
      .filter((ref) => typeof ref === "string" && ref !== "");

    const starts = members.filter((n) => n.tag === "startEvent");
    const paths = enumeratePaths(starts, outgoing, index, { maxPaths, maxDepth });

    return {
      id: process.id,
      name: process.name,
      isExecutable: process.isExecutable,
      counts: {
        events: members.filter((n) => EVENT_TAGS.has(n.tag)).length,
        startEvents: members.filter((n) => n.tag === "startEvent").length,
        endEvents: members.filter((n) => n.tag === "endEvent").length,
        tasks: members.filter((n) => TASK_TAGS.has(n.tag)).length,
        gateways: members.filter((n) => GATEWAY_TAGS.has(n.tag)).length,
      },
      byTag,
      lanes,
      businessRules,
      paths,
    };
  });

  const participants = index.participants.map((p) => p.name || p.id || "(participante sin nombre)");
  return { processes, participants, markdown: toMarkdown(processes, participants) };
}

/**
 * Enumera caminos desde los eventos de inicio hasta un fin, un nodo sin salida o un ciclo.
 * La búsqueda se detiene al alcanzar `maxPaths` o `maxDepth` y lo indica con `truncated`.
 *
 * @param {import('./bpmn.js').BpmnNode[]} starts
 * @param {Map<string, import('./bpmn.js').BpmnFlow[]>} outgoing
 * @param {import('./bpmn.js').BpmnIndex} index
 * @param {{maxPaths:number, maxDepth:number}} limits
 * @returns {{paths: string[][], total: number, truncated: boolean, hasLoops: boolean}}
 */
function enumeratePaths(starts, outgoing, index, { maxPaths, maxDepth }) {
  const paths = [];
  let total = 0;
  let truncated = false;
  let hasLoops = false;

  const label = (id) => {
    const node = index.nodes.get(id);
    if (!node) return id;
    return node.name ? node.name : node.id;
  };

  /**
   * @param {string} nodeId
   * @param {string[]} trail Ids ya recorridos en este camino.
   */
  const walk = (nodeId, trail) => {
    if (total >= maxPaths) {
      truncated = true;
      return;
    }
    const node = index.nodes.get(nodeId);
    const nextTrail = [...trail, nodeId];
    const flows = outgoing.get(nodeId) ?? [];

    // Fin del camino: evento de fin, nodo sin salidas o profundidad máxima.
    if (!node || node.tag === "endEvent" || flows.length === 0) {
      total++;
      paths.push(nextTrail.map(label));
      return;
    }
    if (nextTrail.length >= maxDepth) {
      truncated = true;
      total++;
      paths.push([...nextTrail.map(label), "…"]);
      return;
    }

    for (const flow of flows) {
      if (trail.includes(flow.targetRef) || nextTrail.includes(flow.targetRef)) {
        // Ciclo: el camino vuelve a un nodo ya visitado. Se registra y se corta.
        hasLoops = true;
        total++;
        paths.push([...nextTrail.map(label), `↺ ${label(flow.targetRef)}`]);
        continue;
      }
      walk(flow.targetRef, nextTrail);
    }
  };

  for (const start of starts) walk(start.id, []);
  return { paths: paths.slice(0, maxPaths), total, truncated, hasLoops };
}

/**
 * Texto en Markdown con el resumen, pensado para leerlo en el chat.
 * @param {ProcessSummary[]} processes
 * @param {string[]} participants
 * @returns {string}
 */
function toMarkdown(processes, participants) {
  const lines = [];
  if (participants.length > 0) lines.push(`**Participantes:** ${participants.join(", ")}`, "");
  for (const p of processes) {
    lines.push(`## Proceso: ${p.name || p.id || "(sin nombre)"}`);
    lines.push(
      `- Eventos de inicio: ${p.counts.startEvents}, de fin: ${p.counts.endEvents}`,
      `- Actividades: ${p.counts.tasks}, pasarelas: ${p.counts.gateways}`,
    );
    if (p.lanes.length > 0) lines.push(`- Carriles: ${p.lanes.join(", ")}`);
    if (p.businessRules.length > 0) lines.push(`- Decisiones DMN invocadas: ${p.businessRules.join(", ")}`);
    lines.push(`- Caminos encontrados: ${p.paths.total}${p.paths.truncated ? " (lista truncada)" : ""}`);
    if (p.paths.hasLoops) lines.push("- El proceso contiene bucles (↺).");
    for (const path of p.paths.paths) lines.push(`  - ${path.join(" → ")}`);
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
}
