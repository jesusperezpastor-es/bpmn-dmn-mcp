/**
 * Pruebas de la validación estructural de modelos BPMN.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateBpmn, loadBpmn, BpmnError } from "../src/bpmn.js";
import { parseXml } from "../src/xml.js";

const example = (name) => readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");

const VALID = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Defs" targetNamespace="http://example.org">
  <bpmn:process id="P1" isExecutable="true">
    <bpmn:startEvent id="Start" name="Inicio">
      <bpmn:outgoing>F1</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:task id="T1" name="Revisar">
      <bpmn:incoming>F1</bpmn:incoming>
      <bpmn:outgoing>F2</bpmn:outgoing>
    </bpmn:task>
    <bpmn:endEvent id="End" name="Fin">
      <bpmn:incoming>F2</bpmn:incoming>
    </bpmn:endEvent>
    <bpmn:sequenceFlow id="F1" sourceRef="Start" targetRef="T1" />
    <bpmn:sequenceFlow id="F2" sourceRef="T1" targetRef="End" />
  </bpmn:process>
</bpmn:definitions>`;

test("un modelo válido no tiene errores ni avisos", () => {
  const result = validateBpmn(VALID);
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.stats, { processes: 1, flowNodes: 3, sequenceFlows: 2 });
});

test("el ejemplo de aprobación de contratos es válido", () => {
  const result = validateBpmn(example("aprobacion-contratos.bpmn"));
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.deepEqual(result.warnings, []);
  assert.equal(result.stats.processes, 1);
});

test("XML mal formado produce BPM-V001", () => {
  const result = validateBpmn(VALID.replace("</bpmn:definitions>", ""));
  assert.equal(result.valid, false);
  assert.equal(result.errors[0].code, "BPM-V001");
  assert.match(result.errors[0].message, /mal formado/);
});

test("una raíz que no es definitions produce BPM-V002", () => {
  const result = validateBpmn("<otra/>");
  assert.equal(result.errors[0].code, "BPM-V002");
});

test("un modelo sin process es inválido (BPM-V003)", () => {
  const result = validateBpmn('<bpmn:definitions xmlns:bpmn="x"/>');
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.code === "BPM-V003"));
});

test("un targetRef inexistente produce BPM-V006", () => {
  const result = validateBpmn(VALID.replace('targetRef="End"', 'targetRef="Fin"'));
  assert.equal(result.valid, false);
  const error = result.errors.find((e) => e.code === "BPM-V006");
  assert.ok(error);
  assert.equal(error.elementId, "F2");
  assert.match(error.message, /"Fin"/);
});

test("un flujo sin sourceRef produce BPM-V005", () => {
  const result = validateBpmn(VALID.replace('sourceRef="T1" ', ""));
  assert.ok(result.errors.some((e) => e.code === "BPM-V005"));
});

test("los identificadores duplicados producen BPM-V004", () => {
  const result = validateBpmn(VALID.replace('id="T1"', 'id="Start"'));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.code === "BPM-V004" && e.elementId === "Start"));
});

test("incoming que no es un flujo produce BPM-V007", () => {
  const result = validateBpmn(VALID.replace("<bpmn:incoming>F1</bpmn:incoming>", "<bpmn:incoming>F9</bpmn:incoming>"));
  assert.ok(result.errors.some((e) => e.code === "BPM-V007" && e.message.includes('"F9"')));
});

test("incoming que no coincide con el flujo genera aviso BPM-V010, no error", () => {
  const xml = VALID.replace("<bpmn:incoming>F2</bpmn:incoming>", "<bpmn:incoming>F1</bpmn:incoming>");
  const result = validateBpmn(xml);
  assert.ok(result.warnings.some((w) => w.code === "BPM-V010"));
});

test("un modelo sin evento de inicio genera aviso BPM-V009, no error", () => {
  const xml = VALID.replace('<bpmn:startEvent id="Start" name="Inicio">', '<bpmn:task id="Start" name="Inicio">')
    .replace("</bpmn:startEvent>", "</bpmn:task>");
  const result = validateBpmn(xml);
  assert.equal(result.valid, true);
  assert.ok(result.warnings.some((w) => w.code === "BPM-V009"));
});

test("una forma del diagrama que referencia un elemento inexistente produce BPM-V008", () => {
  const xml = VALID.replace(
    "</bpmn:definitions>",
    `<bpmndi:BPMNDiagram id="D"><bpmndi:BPMNPlane id="PL" bpmnElement="P1">` +
      `<bpmndi:BPMNShape id="S1" bpmnElement="Fantasma"/></bpmndi:BPMNPlane></bpmndi:BPMNDiagram></bpmn:definitions>`,
  );
  const result = validateBpmn(xml);
  assert.ok(result.errors.some((e) => e.code === "BPM-V008" && e.message.includes('"Fantasma"')));
});

test("loadBpmn indexa nodos, flujos, procesos, participantes y carriles", () => {
  const index = loadBpmn(example("aprobacion-contratos.bpmn"));
  assert.equal(index.processes.length, 1);
  assert.equal(index.participants[0].name, "Departamento de compras");
  assert.equal(index.lanes.length, 3);
  assert.equal(index.nodes.get("G1").tag, "exclusiveGateway");
  assert.equal(index.flows.get("F4").hasCondition, true);
  assert.equal(index.flows.get("F3").hasCondition, false);
});

test("loadBpmn rechaza raíces que no son definitions", () => {
  assert.throws(() => loadBpmn("<x/>"), BpmnError);
  // Comprobamos también que el parser sigue siendo el que lee la raíz.
  assert.equal(parseXml("<definitions/>").localName, "definitions");
});

// Diagrama parcial sobre el modelo VALID: se dibujan las formas y los conectores indicados.
const withDiagram = (shapes, edges) =>
  VALID.replace(
    "</bpmn:definitions>",
    `<bpmndi:BPMNDiagram id="D"><bpmndi:BPMNPlane id="PL" bpmnElement="P1">${shapes}${edges}` +
      `</bpmndi:BPMNPlane></bpmndi:BPMNDiagram></bpmn:definitions>`,
  );
const SHAPES_ALL = `<bpmndi:BPMNShape id="sS" bpmnElement="Start"/><bpmndi:BPMNShape id="sT" bpmnElement="T1"/><bpmndi:BPMNShape id="sE" bpmnElement="End"/>`;
const EDGE_F1 = `<bpmndi:BPMNEdge id="eF1" bpmnElement="F1"/>`;
const EDGE_F2 = `<bpmndi:BPMNEdge id="eF2" bpmnElement="F2"/>`;

test("un flujo sin conector en un diagrama existente produce el aviso BPM-V011, no un error", () => {
  const result = validateBpmn(withDiagram(SHAPES_ALL, EDGE_F1));
  assert.equal(result.valid, true);
  assert.ok(result.warnings.some((w) => w.code === "BPM-V011" && w.elementId === "F2"));
});

test("un nodo sin forma en un diagrama existente produce el aviso BPM-V012", () => {
  const shapes = `<bpmndi:BPMNShape id="sS" bpmnElement="Start"/><bpmndi:BPMNShape id="sT" bpmnElement="T1"/>`;
  const result = validateBpmn(withDiagram(shapes, EDGE_F1 + EDGE_F2));
  assert.equal(result.valid, true);
  assert.ok(result.warnings.some((w) => w.code === "BPM-V012" && w.elementId === "End"));
});

test("un diagrama completo no genera avisos de conectores ni formas", () => {
  const result = validateBpmn(withDiagram(SHAPES_ALL, EDGE_F1 + EDGE_F2));
  assert.deepEqual(result.warnings, []);
});
