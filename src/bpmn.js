/**
 * Lectura e indexado de modelos BPMN 2.0, y validación estructural.
 *
 * `loadBpmn` convierte el XML en un índice (nodos, flujos, procesos, carriles y
 * formas del diagrama) que reutilizan la validación, el linter y el resumen.
 * `validateBpmn` aplica las reglas de integridad: referencias rotas, identificadores
 * repetidos y coherencia entre nodos y flujos.
 *
 * @module bpmn
 */

import { parseXml, childrenNamed, XmlSyntaxError } from "./xml.js";

/** Eventos BPMN. */
export const EVENT_TAGS = new Set([
  "startEvent",
  "endEvent",
  "intermediateCatchEvent",
  "intermediateThrowEvent",
  "boundaryEvent",
]);

/** Actividades (tareas y subprocesos). */
export const TASK_TAGS = new Set([
  "task",
  "userTask",
  "serviceTask",
  "scriptTask",
  "businessRuleTask",
  "sendTask",
  "receiveTask",
  "manualTask",
  "callActivity",
  "subProcess",
  "adHocSubProcess",
  "transaction",
]);

/** Pasarelas (decisiones y bifurcaciones). */
export const GATEWAY_TAGS = new Set([
  "exclusiveGateway",
  "parallelGateway",
  "inclusiveGateway",
  "eventBasedGateway",
  "complexGateway",
]);

/** Cualquier elemento que puede estar conectado por flujos de secuencia. */
export const FLOW_NODE_TAGS = new Set([...EVENT_TAGS, ...TASK_TAGS, ...GATEWAY_TAGS]);

/** Error de estructura del documento (p. ej. la raíz no es bpmn:definitions). */
export class BpmnError extends Error {
  constructor(message) {
    super(message);
    this.name = "BpmnError";
  }
}

/**
 * Nodo de flujo (evento, actividad o pasarela).
 * @typedef {Object} BpmnNode
 * @property {string} id Identificador del elemento.
 * @property {string} tag Nombre local del elemento, p. ej. "startEvent".
 * @property {string} name Nombre visible (cadena vacía si no tiene).
 * @property {string|null} processId Id del proceso que contiene el nodo.
 * @property {import('./xml.js').XmlElement} element Elemento XML original.
 */

/**
 * Flujo de secuencia.
 * @typedef {Object} BpmnFlow
 * @property {string} id
 * @property {string} name
 * @property {string} sourceRef Id del nodo de origen (puede no existir).
 * @property {string} targetRef Id del nodo de destino (puede no existir).
 * @property {boolean} hasCondition Si el flujo tiene conditionExpression.
 * @property {string|null} processId
 * @property {import('./xml.js').XmlElement} element
 */

/**
 * Índice de un modelo BPMN ya parseado.
 * @typedef {Object} BpmnIndex
 * @property {import('./xml.js').XmlElement} root Elemento bpmn:definitions.
 * @property {Map<string,string>} ids Todos los ids del documento, con el nombre local de su elemento.
 * @property {string[]} duplicateIds Ids que aparecen más de una vez.
 * @property {Map<string,BpmnNode>} nodes Nodos de flujo por id.
 * @property {Map<string,BpmnFlow>} flows Flujos de secuencia por id.
 * @property {{id:string|null,name:string,isExecutable:boolean,element:import('./xml.js').XmlElement}[]} processes
 * @property {{owner:string,ref:string}[]} diagramRefs Referencias bpmnElement de las formas y conectores del diagrama.
 * @property {Set<string>} shapeRefs Elementos que tienen una forma (BPMNShape) en el diagrama.
 * @property {Set<string>} edgeRefs Elementos que tienen un conector (BPMNEdge) en el diagrama.
 * @property {{id:string|null,name:string,processRef:string|null}[]} participants Pools.
 * @property {{id:string|null,name:string,nodeIds:string[]}[]} lanes Carriles y nodos que contienen.
 */

/**
 * Parsea un modelo BPMN y construye su índice.
 * @param {string} xml Contenido del fichero .bpmn.
 * @returns {BpmnIndex}
 * @throws {XmlSyntaxError} Si el XML está mal formado.
 * @throws {BpmnError} Si la raíz no es bpmn:definitions.
 */
export function loadBpmn(xml) {
  const root = parseXml(xml);
  if (root.localName !== "definitions") {
    throw new BpmnError(`El elemento raíz debe ser definitions, no ${root.name}.`);
  }
  return indexBpmn(root);
}

/**
 * Recorre el árbol y rellena el índice del modelo.
 * @param {import('./xml.js').XmlElement} root
 * @returns {BpmnIndex}
 */
export function indexBpmn(root) {
  /** @type {BpmnIndex} */
  const index = {
    root,
    ids: new Map(),
    duplicateIds: [],
    nodes: new Map(),
    flows: new Map(),
    processes: [],
    diagramRefs: [],
    shapeRefs: new Set(),
    edgeRefs: new Set(),
    participants: [],
    lanes: [],
  };

  /**
   * @param {import('./xml.js').XmlElement} element
   * @param {string|null} processId Proceso que contiene al elemento, si lo hay.
   */
  const visit = (element, processId) => {
    const id = element.attributes.id;
    if (id !== undefined) {
      if (index.ids.has(id) && !index.duplicateIds.includes(id)) index.duplicateIds.push(id);
      if (!index.ids.has(id)) index.ids.set(id, element.localName);
    }

    let currentProcess = processId;
    if (element.localName === "process") {
      currentProcess = id ?? null;
      index.processes.push({
        id: id ?? null,
        name: element.attributes.name ?? "",
        isExecutable: element.attributes.isExecutable === "true",
        element,
      });
    }

    const tag = element.localName;
    if (FLOW_NODE_TAGS.has(tag) && id !== undefined) {
      index.nodes.set(id, {
        id,
        tag,
        name: element.attributes.name ?? "",
        processId: currentProcess,
        element,
      });
    }

    if (tag === "sequenceFlow" && id !== undefined) {
      index.flows.set(id, {
        id,
        name: element.attributes.name ?? "",
        sourceRef: element.attributes.sourceRef ?? "",
        targetRef: element.attributes.targetRef ?? "",
        hasCondition: childrenNamed(element, "conditionExpression").length > 0,
        processId: currentProcess,
        element,
      });
    }

    if (tag === "participant") {
      index.participants.push({
        id: id ?? null,
        name: element.attributes.name ?? "",
        processRef: element.attributes.processRef ?? null,
      });
    }

    if (tag === "lane") {
      index.lanes.push({
        id: id ?? null,
        name: element.attributes.name ?? "",
        nodeIds: childrenNamed(element, "flowNodeRef").map((ref) => ref.text),
      });
    }

    if ((tag === "BPMNShape" || tag === "BPMNEdge") && element.attributes.bpmnElement !== undefined) {
      const ref = element.attributes.bpmnElement;
      index.diagramRefs.push({ owner: id ?? tag, ref });
      if (tag === "BPMNShape") index.shapeRefs.add(ref);
      else index.edgeRefs.add(ref);
    }

    for (const child of element.children) visit(child, currentProcess);
  };

  visit(root, null);

  // Las referencias incoming/outgoing de cada nodo se leen del propio XML.
  for (const node of index.nodes.values()) {
    node.incoming = childrenNamed(node.element, "incoming").map((e) => e.text);
    node.outgoing = childrenNamed(node.element, "outgoing").map((e) => e.text);
  }

  return index;
}

/**
 * Valida la integridad estructural de un modelo BPMN.
 *
 * Errores (el modelo no es válido):
 *  - BPM-V001 XML mal formado.
 *  - BPM-V002 la raíz no es definitions.
 *  - BPM-V003 no hay ningún process.
 *  - BPM-V004 id repetido.
 *  - BPM-V005 un flujo no tiene sourceRef o targetRef.
 *  - BPM-V006 un flujo apunta a un elemento que no existe.
 *  - BPM-V007 incoming/outgoing citan un id que no es un flujo.
 *  - BPM-V008 una forma del diagrama referencia un elemento que no existe.
 *
 * Avisos (el modelo sigue siendo válido):
 *  - BPM-V009 el proceso no tiene evento de inicio.
 *  - BPM-V010 incoming/outgoing no coincide con el flujo real.
 *  - BPM-V011 un flujo no tiene conector (BPMNEdge) en un diagrama que sí existe.
 *  - BPM-V012 un nodo no tiene forma (BPMNShape) en un diagrama que sí existe.
 *
 * @param {string} xml
 * @returns {{valid:boolean, errors:Array<object>, warnings:Array<object>, stats:{processes:number, flowNodes:number, sequenceFlows:number}}}
 */
export function validateBpmn(xml) {
  const errors = [];
  const warnings = [];
  const stats = { processes: 0, flowNodes: 0, sequenceFlows: 0 };
  const result = () => ({ valid: errors.length === 0, errors, warnings, stats });

  let index;
  try {
    index = loadBpmn(xml);
  } catch (error) {
    if (error instanceof XmlSyntaxError) {
      errors.push({ code: "BPM-V001", severity: "error", message: `XML mal formado: ${error.message}` });
    } else {
      errors.push({ code: "BPM-V002", severity: "error", message: error.message });
    }
    return result();
  }

  stats.processes = index.processes.length;
  stats.flowNodes = index.nodes.size;
  stats.sequenceFlows = index.flows.size;

  if (index.processes.length === 0) {
    errors.push({ code: "BPM-V003", severity: "error", message: "No se encontró ningún elemento process." });
  }

  for (const id of index.duplicateIds) {
    errors.push({ code: "BPM-V004", severity: "error", elementId: id, message: `Identificador duplicado "${id}".` });
  }

  // Cada flujo debe tener origen y destino existentes.
  for (const flow of index.flows.values()) {
    for (const [attr, ref] of [["sourceRef", flow.sourceRef], ["targetRef", flow.targetRef]]) {
      if (ref === "") {
        errors.push({
          code: "BPM-V005",
          severity: "error",
          elementId: flow.id,
          message: `El flujo "${flow.id}" no tiene ${attr}.`,
        });
      } else if (!index.ids.has(ref)) {
        errors.push({
          code: "BPM-V006",
          severity: "error",
          elementId: flow.id,
          message: `El flujo "${flow.id}" referencia "${ref}" en ${attr}, pero ese elemento no existe.`,
        });
      }
    }
  }

  // incoming/outgoing deben citar flujos existentes, y coherentes con sus extremos.
  for (const node of index.nodes.values()) {
    for (const flowId of node.incoming) {
      const flow = index.flows.get(flowId);
      if (!flow) {
        errors.push({
          code: "BPM-V007",
          severity: "error",
          elementId: node.id,
          message: `El elemento "${node.id}" declara incoming "${flowId}", que no es un sequenceFlow.`,
        });
      } else if (flow.targetRef !== node.id) {
        warnings.push({
          code: "BPM-V010",
          severity: "warning",
          elementId: node.id,
          message: `El elemento "${node.id}" declara incoming "${flowId}", pero ese flujo apunta a "${flow.targetRef}".`,
        });
      }
    }
    for (const flowId of node.outgoing) {
      const flow = index.flows.get(flowId);
      if (!flow) {
        errors.push({
          code: "BPM-V007",
          severity: "error",
          elementId: node.id,
          message: `El elemento "${node.id}" declara outgoing "${flowId}", que no es un sequenceFlow.`,
        });
      } else if (flow.sourceRef !== node.id) {
        warnings.push({
          code: "BPM-V010",
          severity: "warning",
          elementId: node.id,
          message: `El elemento "${node.id}" declara outgoing "${flowId}", pero ese flujo sale de "${flow.sourceRef}".`,
        });
      }
    }
  }

  // Las formas del diagrama deben apuntar a elementos del modelo.
  for (const { owner, ref } of index.diagramRefs) {
    if (!index.ids.has(ref)) {
      errors.push({
        code: "BPM-V008",
        severity: "error",
        elementId: owner,
        message: `El diagrama referencia "${ref}" en "${owner}", pero ese elemento no existe.`,
      });
    }
  }

  // Si el modelo incluye diagrama, cada flujo debe tener su conector dibujado
  // y cada nodo su forma. Sin diagrama no se comprueba (es opcional en BPMN).
  if (index.diagramRefs.length > 0) {
    for (const flow of index.flows.values()) {
      if (!index.edgeRefs.has(flow.id)) {
        warnings.push({
          code: "BPM-V011",
          severity: "warning",
          elementId: flow.id,
          message: `El flujo "${flow.id}" no tiene conector (BPMNEdge) en el diagrama: no se dibujará.`,
        });
      }
    }
    for (const node of index.nodes.values()) {
      if (!index.shapeRefs.has(node.id)) {
        warnings.push({
          code: "BPM-V012",
          severity: "warning",
          elementId: node.id,
          message: `El elemento "${node.id}" no tiene forma (BPMNShape) en el diagrama.`,
        });
      }
    }
  }

  // Cada proceso ejecutable debería empezar en un evento de inicio.
  const nodesByProcess = groupBy([...index.nodes.values()], (n) => n.processId);
  for (const process of index.processes) {
    const nodes = nodesByProcess.get(process.id) ?? [];
    if (nodes.length > 0 && !nodes.some((n) => n.tag === "startEvent")) {
      warnings.push({
        code: "BPM-V009",
        severity: "warning",
        elementId: process.id ?? undefined,
        message: `El proceso "${process.id}" no tiene ningún evento de inicio (startEvent).`,
      });
    }
  }

  return result();
}

/**
 * Agrupa elementos por una clave.
 * @template T
 * @param {T[]} items
 * @param {(item:T)=>string|null} keyOf
 * @returns {Map<string|null, T[]>}
 */
export function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}
