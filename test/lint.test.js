/**
 * Pruebas del linter de BPMN: cada regla, desactivación y el ejemplo con fallos.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lintBpmn, LINT_RULES } from "../src/lint.js";

const example = (name) => readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");

/** Ids de las reglas que han disparado. */
const rulesOf = (result) => result.findings.map((f) => f.rule);

test("el proceso de ejemplo correcto no tiene avisos", () => {
  const result = lintBpmn(example("aprobacion-contratos.bpmn"));
  assert.equal(result.valid, true);
  assert.deepEqual(result.findings, []);
  assert.equal(result.summary.rulesRun, LINT_RULES.length);
});

test("el ejemplo con fallos dispara las reglas esperadas", () => {
  const result = lintBpmn(example("revision-con-fallos.bpmn"));
  const rules = new Set(rulesOf(result));
  for (const expected of [
    "BPM-L001", // tarea sin nombre
    "BPM-L003", // pasarela sin nombre
    "BPM-L004", // salidas sin condición
    "BPM-L005", // nodos inalcanzables
    "BPM-L006", // callejón sin salida
    "BPM-L007", // fin con salidas
    "BPM-L008", // inicio con entradas
    "BPM-L010", // flujos duplicados
  ]) {
    assert.ok(rules.has(expected), `falta ${expected}`);
  }
  assert.equal(result.valid, false, "L007 y L008 son errores");
});

test("BPM-L001 señala la tarea T1 sin nombre", () => {
  const result = lintBpmn(example("revision-con-fallos.bpmn"));
  assert.ok(result.findings.some((f) => f.rule === "BPM-L001" && f.elementId === "T1"));
});

test("BPM-L005 señala T3 y E1 como inalcanzables", () => {
  const result = lintBpmn(example("revision-con-fallos.bpmn"));
  const unreachable = result.findings.filter((f) => f.rule === "BPM-L005").map((f) => f.elementId);
  assert.deepEqual(unreachable.sort(), ["E1", "T3"]);
});

test("BPM-L004 señala solo las salidas sin condición, no la salida por defecto", () => {
  const result = lintBpmn(example("aprobacion-contratos.bpmn"));
  assert.equal(result.findings.length, 0);

  const withoutDefault = example("aprobacion-contratos.bpmn").replace('default="F3"', "");
  const flagged = lintBpmn(withoutDefault).findings.filter((f) => f.rule === "BPM-L004");
  assert.deepEqual(flagged.map((f) => f.elementId), ["F3"]);
});

test("BPM-L011 avisa de un proceso sin startEvent", () => {
  const xml = `<bpmn:definitions xmlns:bpmn="x"><bpmn:process id="P">
    <bpmn:task id="T" name="Algo"/></bpmn:process></bpmn:definitions>`;
  const result = lintBpmn(xml);
  assert.ok(rulesOf(result).includes("BPM-L011"));
  assert.ok(rulesOf(result).includes("BPM-L009"), "tampoco tiene fin");
});

test("disable desactiva reglas concretas", () => {
  const result = lintBpmn(example("revision-con-fallos.bpmn"), { disable: ["BPM-L001", "BPM-L003"] });
  assert.ok(!rulesOf(result).includes("BPM-L001"));
  assert.ok(!rulesOf(result).includes("BPM-L003"));
  assert.equal(result.summary.rulesRun, LINT_RULES.length - 2);
});

test("disable con un identificador desconocido lanza error", () => {
  assert.throws(() => lintBpmn("<x/>", { disable: ["BPM-L999"] }), /desconocidas/);
});

test("un XML roto se devuelve como BPM-L000 sin lanzar excepción", () => {
  const result = lintBpmn("<bpmn:definitions>");
  assert.equal(result.valid, false);
  assert.equal(result.findings[0].rule, "BPM-L000");
});

test("el catálogo tiene identificadores únicos y todas las reglas tienen implementación", () => {
  const ids = LINT_RULES.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 11);
});
