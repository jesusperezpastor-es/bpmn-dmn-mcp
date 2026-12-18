/**
 * Pruebas del resumen de procesos: conteos, carriles, decisiones, caminos y bucles.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { summarizeBpmn } from "../src/summarize.js";

const example = (name) => readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");

test("resume el proceso de ejemplo: conteos, carriles y decisiones", () => {
  const summary = summarizeBpmn(example("aprobacion-contratos.bpmn"));
  assert.deepEqual(summary.participants, ["Departamento de compras"]);
  assert.equal(summary.processes.length, 1);

  const p = summary.processes[0];
  assert.equal(p.name, "Aprobación de solicitud de compra");
  assert.equal(p.isExecutable, true);
  assert.deepEqual(p.counts, { events: 2, startEvents: 1, endEvents: 1, tasks: 4, gateways: 1 });
  assert.deepEqual(p.lanes, ["Solicitante", "Responsable", "Finanzas"]);
  assert.deepEqual(p.businessRules, ["Descuento"]);
});

test("enumera los dos caminos posibles del ejemplo", () => {
  const { paths } = summarizeBpmn(example("aprobacion-contratos.bpmn")).processes[0];
  assert.equal(paths.total, 2);
  assert.equal(paths.truncated, false);
  assert.equal(paths.hasLoops, false);
  assert.deepEqual(paths.paths[0], [
    "Solicitud recibida",
    "Revisar solicitud",
    "¿Importe superior a 1.000 €?",
    "Calcular descuento",
    "Registrar pedido",
    "Pedido registrado",
  ]);
  assert.ok(paths.paths[1].includes("Aprobar con director"));
});

test("el markdown incluye el proceso, los caminos y las decisiones", () => {
  const { markdown } = summarizeBpmn(example("aprobacion-contratos.bpmn"));
  assert.match(markdown, /## Proceso: Aprobación de solicitud de compra/);
  assert.match(markdown, /Decisiones DMN invocadas: Descuento/);
  assert.match(markdown, /Caminos encontrados: 2/);
  assert.match(markdown, /→/);
});

test("detecta bucles y los marca en el camino", () => {
  const xml = `<bpmn:definitions xmlns:bpmn="x"><bpmn:process id="P" name="Bucle">
    <bpmn:startEvent id="S" name="Inicio"/>
    <bpmn:task id="A" name="Pedir datos"/>
    <bpmn:exclusiveGateway id="G" name="¿Completo?"/>
    <bpmn:endEvent id="E" name="Fin"/>
    <bpmn:sequenceFlow id="F1" sourceRef="S" targetRef="A"/>
    <bpmn:sequenceFlow id="F2" sourceRef="A" targetRef="G"/>
    <bpmn:sequenceFlow id="F3" sourceRef="G" targetRef="A"/>
    <bpmn:sequenceFlow id="F4" sourceRef="G" targetRef="E"/>
  </bpmn:process></bpmn:definitions>`;
  const { paths } = summarizeBpmn(xml).processes[0];
  assert.equal(paths.hasLoops, true);
  assert.ok(paths.paths.some((p) => p.some((step) => step.startsWith("↺"))));
});

test("limita el número de caminos y lo indica", () => {
  // Dos bifurcaciones en serie: 4 caminos posibles.
  const xml = `<bpmn:definitions xmlns:bpmn="x"><bpmn:process id="P" name="Grande">
    <bpmn:startEvent id="S" name="Inicio"/>
    <bpmn:exclusiveGateway id="G1" name="¿A?"/>
    <bpmn:task id="A1" name="A1"/><bpmn:task id="A2" name="A2"/>
    <bpmn:exclusiveGateway id="G2" name="¿B?"/>
    <bpmn:task id="B1" name="B1"/><bpmn:task id="B2" name="B2"/>
    <bpmn:endEvent id="E" name="Fin"/>
    <bpmn:sequenceFlow id="F0" sourceRef="S" targetRef="G1"/>
    <bpmn:sequenceFlow id="F1" sourceRef="G1" targetRef="A1"/>
    <bpmn:sequenceFlow id="F2" sourceRef="G1" targetRef="A2"/>
    <bpmn:sequenceFlow id="F3" sourceRef="A1" targetRef="G2"/>
    <bpmn:sequenceFlow id="F4" sourceRef="A2" targetRef="G2"/>
    <bpmn:sequenceFlow id="F5" sourceRef="G2" targetRef="B1"/>
    <bpmn:sequenceFlow id="F6" sourceRef="G2" targetRef="B2"/>
    <bpmn:sequenceFlow id="F7" sourceRef="B1" targetRef="E"/>
    <bpmn:sequenceFlow id="F8" sourceRef="B2" targetRef="E"/>
  </bpmn:process></bpmn:definitions>`;
  const { paths } = summarizeBpmn(xml, { maxPaths: 3 }).processes[0];
  assert.equal(paths.paths.length, 3);
  assert.equal(paths.truncated, true);
  assert.equal(paths.total, 3);
});

test("un modelo sin procesos devuelve listas vacías", () => {
  const summary = summarizeBpmn('<bpmn:definitions xmlns:bpmn="x"/>');
  assert.deepEqual(summary.processes, []);
  assert.deepEqual(summary.participants, []);
});

test("un XML que no es BPMN lanza error", () => {
  assert.throws(() => summarizeBpmn("<otra/>"), /definitions/);
});
