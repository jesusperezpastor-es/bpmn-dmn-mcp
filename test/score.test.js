/**
 * Pruebas del sistema de scoring (score_bpmn y score_dmn).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scoreBpmn, scoreDmn } from "../src/score.js";

const example = (name) => readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");

test("scoreBpmn: el proceso de ejemplo correcto tiene un score alto", () => {
  const result = scoreBpmn(example("aprobacion-contratos.bpmn"));
  assert.equal(result.error, undefined);
  assert.equal(typeof result.score, "number");
  assert.ok(result.score >= 70, `se esperaba un score alto, se obtuvo ${result.score}`);
  assert.ok(result.categories.structure);
  assert.ok(result.categories.naming);
  assert.ok(result.categories.logic);
  assert.ok(result.categories.improvements);
  assert.ok(result.summary.level);
});

test("scoreBpmn: el ejemplo con fallos tiene un score más bajo", () => {
  const bueno = scoreBpmn(example("aprobacion-contratos.bpmn"));
  const conFallos = scoreBpmn(example("revision-con-fallos.bpmn"));
  assert.ok(conFallos.score < bueno.score, "el ejemplo con fallos debería puntuar menos");
});

test("scoreBpmn: un XML mal formado devuelve error, no excepción", () => {
  const result = scoreBpmn("<definitions><process>");
  assert.equal(result.error, true);
  assert.equal(result.score, 0);
});

test("scoreBpmn: el score nunca sale de 0-100", () => {
  const result = scoreBpmn(example("revision-con-fallos.bpmn"));
  assert.ok(result.score >= 0 && result.score <= 100);
});

test("scoreDmn: la tabla correcta tiene un score alto", () => {
  const result = scoreDmn(example("descuentos.dmn"));
  assert.equal(result.error, undefined);
  assert.ok(result.score >= 70, `se esperaba un score alto, se obtuvo ${result.score}`);
  assert.ok(result.categories.structure);
  assert.ok(result.categories.quality);
  assert.ok(result.categories.completeness);
});

test("scoreDmn: la tabla con solapamientos puntúa menos que la correcta", () => {
  const buena = scoreDmn(example("descuentos.dmn"));
  const solapada = scoreDmn(example("descuentos-solapado.dmn"));
  assert.ok(solapada.score < buena.score, "la tabla solapada debería puntuar menos");
});

test("scoreDmn: con dominios detecta huecos y baja la completitud", () => {
  const sinDominios = scoreDmn(example("descuentos.dmn"));
  const conDominios = scoreDmn(example("descuentos.dmn"), {
    "Tipo cliente": ["VIP", "Estándar", "Empresa"],
    Importe: [500, 1500],
  });
  assert.equal(conDominios.categories.completeness.max, 25);
  assert.equal(sinDominios.categories.completeness.max, 10);
  // Empresa no tiene regla en descuentos.dmn: debe aparecer como hueco.
  assert.ok(conDominios.categories.completeness.items.some((i) => i.issue.includes("sin cobertura")));
});

test("scoreDmn: un XML mal formado no lanza excepción y puntúa bajo", () => {
  const result = scoreDmn("<definitions><decision>");
  assert.equal(typeof result.score, "number");
  assert.ok(result.score < 50, `se esperaba un score bajo, se obtuvo ${result.score}`);
});

// --- Revisión: consistencia del desglose, penalizaciones proporcionales y diagrama ---

test("scoreBpmn: el desglose por categorías suma exactamente el score", () => {
  for (const name of ["aprobacion-contratos.bpmn", "revision-con-fallos.bpmn"]) {
    const result = scoreBpmn(example(name));
    const sum = Object.values(result.categories).reduce((s, c) => s + c.score, 0);
    assert.equal(sum, result.score, `desglose ${sum} ≠ total ${result.score} en ${name}`);
  }
});

test("scoreBpmn: el proceso de aprobación de contratos, completo, obtiene 100", () => {
  assert.equal(scoreBpmn(example("aprobacion-contratos.bpmn")).score, 100);
});

test("scoreBpmn: un fallo aislado penaliza en proporción, no el peso entero", () => {
  // Quitar el nombre a 1 de las 4 tareas resta 10 * 1/4 = 2,5 puntos de Nombres.
  const xml = example("aprobacion-contratos.bpmn").replace('name="Revisar solicitud"', "");
  const result = scoreBpmn(xml);
  assert.equal(result.categories.naming.score, 28);
  assert.equal(result.score, 98);
});

test("scoreBpmn: un diagrama sin conectores baja la estructura en proporción", () => {
  const xml = example("aprobacion-contratos.bpmn").replace(/<bpmndi:BPMNEdge[\s\S]*?<\/bpmndi:BPMNEdge>/g, "");
  const result = scoreBpmn(xml);
  const diagram = result.categories.structure.items.find((i) => i.issue.includes("sin forma o conector"));
  assert.ok(diagram, "debería avisar de los elementos sin conector");
  assert.ok(result.score < 100);
});

test("scoreBpmn: sin diagrama se descuenta el peso completo del diagrama", () => {
  // Modelo mínimo sin BPMNDiagram y sin documentación: pierde 5 (diagrama) del bloque Estructura.
  const xml = `<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="D">
    <bpmn:process id="P" isExecutable="true">
      <bpmn:startEvent id="S" name="Inicio"><bpmn:outgoing>F1</bpmn:outgoing></bpmn:startEvent>
      <bpmn:task id="T" name="Revisar"><bpmn:incoming>F1</bpmn:incoming><bpmn:outgoing>F2</bpmn:outgoing></bpmn:task>
      <bpmn:endEvent id="E" name="Fin"><bpmn:incoming>F2</bpmn:incoming></bpmn:endEvent>
      <bpmn:sequenceFlow id="F1" sourceRef="S" targetRef="T"/>
      <bpmn:sequenceFlow id="F2" sourceRef="T" targetRef="E"/>
    </bpmn:process></bpmn:definitions>`;
  const result = scoreBpmn(xml);
  assert.equal(result.categories.structure.score, 35);
});

test("scoreBpmn: la documentación del proceso se comprueba de verdad", () => {
  const sin = scoreBpmn(example("revision-con-fallos.bpmn"));
  const item = sin.categories.improvements.items.find((i) => i.issue.includes("no tiene documentación"));
  assert.ok(item, "debería avisar de la falta de documentación");
});

test("scoreDmn: sin dominios el score se escala a 100 y lo indica en note", () => {
  const result = scoreDmn(example("descuentos.dmn"));
  assert.equal(result.categories.completeness.max, 10);
  assert.ok(result.note && result.note.includes("85"), "debería explicar la escala");
});

test("scoreDmn: con dominios no hay note y la completitud vale 25", () => {
  const result = scoreDmn(example("descuentos.dmn"), { "Tipo cliente": ["VIP", "Estándar", "Empresa"], Importe: [500, 1500] });
  assert.equal(result.note, undefined);
  assert.equal(result.categories.completeness.max, 25);
});

test("scoreDmn: una entrada sin etiqueta baja la completitud en proporción", () => {
  const xml = example("descuentos.dmn").replace('label="Importe"', "");
  const result = scoreDmn(xml);
  const item = result.categories.completeness.items.find((i) => i.issue.includes("sin etiqueta"));
  assert.ok(item, "debería avisar de la entrada sin etiqueta");
  // Pesa 10; 1 de 2 entradas sin etiqueta pierde 5 → consigue 5.
  assert.equal(item.points, 5);
  assert.equal(item.max, 10);
});
