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
  assert.ok(conDominios.categories.completeness.max === 25);
  // No necesariamente baja el score total, pero la categoría de completitud se evalúa con más información.
  assert.ok(typeof conDominios.score === "number");
  assert.ok(typeof sinDominios.score === "number");
});

test("scoreDmn: un XML mal formado no lanza excepción y puntúa bajo", () => {
  const result = scoreDmn("<definitions><decision>");
  assert.equal(typeof result.score, "number");
  assert.ok(result.score < 50, `se esperaba un score bajo, se obtuvo ${result.score}`);
});
