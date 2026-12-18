/**
 * Pruebas de evaluación de decisiones DMN según su política de acierto.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluateDmn, DmnError } from "../src/dmn.js";

const example = (name) => readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");

/** Tabla DMN mínima con una entrada "x" y una salida "y". */
function table({ hitPolicy = "UNIQUE", aggregation, outputValues, rules, decisionId = "D" }) {
  const agg = aggregation ? ` aggregation="${aggregation}"` : "";
  const ov = outputValues ? `<outputValues><text>${outputValues}</text></outputValues>` : "";
  const rs = rules
    .map(
      (r, n) =>
        `<rule id="R${n + 1}"><inputEntry><text>${r.in}</text></inputEntry>` +
        `<outputEntry><text>${r.out}</text></outputEntry></rule>`,
    )
    .join("");
  return (
    `<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/">` +
    `<decision id="${decisionId}" name="Decisión ${decisionId}"><decisionTable hitPolicy="${hitPolicy}"${agg}>` +
    `<input id="i"><inputExpression><text>x</text></inputExpression></input>` +
    `<output id="o" name="y">${ov}</output>` +
    rs +
    `</decisionTable></decision></definitions>`
  );
}

test("evalúa el ejemplo de descuentos para un cliente VIP de importe alto", () => {
  const result = evaluateDmn(example("descuentos.dmn"), { "Tipo cliente": "VIP", Importe: 1200 });
  assert.equal(result.decisionId, "Descuento");
  assert.equal(result.hitPolicy, "UNIQUE");
  assert.deepEqual(result.matchedRules, ["R1"]);
  assert.deepEqual(result.result, { Descuento: 15 });
});

test("evalúa el ejemplo de descuentos para un cliente Estándar de importe bajo", () => {
  const result = evaluateDmn(example("descuentos.dmn"), { "Tipo cliente": "Estándar", Importe: 300 });
  assert.deepEqual(result.matchedRules, ["R4"]);
  assert.deepEqual(result.result, { Descuento: 0 });
});

test("UNIQUE con reglas solapadas lanza error de violación", () => {
  assert.throws(
    () => evaluateDmn(example("descuentos-solapado.dmn"), { "Tipo cliente": "VIP", Importe: 1200 }),
    (error) => error instanceof DmnError && /UNIQUE se viola/.test(error.message),
  );
});

test("sin coincidencias UNIQUE devuelve null y no lanza error", () => {
  const xml = table({ rules: [{ in: '"A"', out: "1" }] });
  const result = evaluateDmn(xml, { x: "B" });
  assert.equal(result.result, null);
  assert.deepEqual(result.matchedRules, []);
});

test("FIRST devuelve la primera coincidencia en orden de tabla", () => {
  const xml = table({
    hitPolicy: "FIRST",
    rules: [
      { in: "[1..10]", out: "10" },
      { in: "[5..15]", out: "20" },
    ],
  });
  const result = evaluateDmn(xml, { x: 7 });
  assert.deepEqual(result.matchedRules, ["R1", "R2"]);
  assert.deepEqual(result.result, { y: 10 });
});

test("PRIORITY ordena por outputValues y devuelve la de mayor prioridad", () => {
  const xml = table({
    hitPolicy: "PRIORITY",
    outputValues: '"Alta","Media","Baja"',
    rules: [
      { in: "[1..10]", out: '"Baja"' },
      { in: "[5..15]", out: '"Alta"' },
      { in: "[1..20]", out: '"Media"' },
    ],
  });
  const result = evaluateDmn(xml, { x: 7 });
  assert.deepEqual(result.result, { y: "Alta" });
});

test("ANY devuelve el resultado común si todas las coincidencias coinciden", () => {
  const xml = table({
    hitPolicy: "ANY",
    rules: [
      { in: "[1..10]", out: "1" },
      { in: "[5..15]", out: "1" },
    ],
  });
  assert.deepEqual(evaluateDmn(xml, { x: 7 }).result, { y: 1 });
});

test("ANY con resultados distintos lanza error", () => {
  const xml = table({
    hitPolicy: "ANY",
    rules: [
      { in: "[1..10]", out: "1" },
      { in: "[5..15]", out: "2" },
    ],
  });
  assert.throws(() => evaluateDmn(xml, { x: 7 }), /ANY se viola/);
});

test("COLLECT devuelve la lista de resultados", () => {
  const xml = table({
    hitPolicy: "COLLECT",
    rules: [
      { in: "[1..10]", out: "1" },
      { in: "[5..15]", out: "2" },
    ],
  });
  assert.deepEqual(evaluateDmn(xml, { x: 7 }).result, [{ y: 1 }, { y: 2 }]);
});

test("COLLECT con SUM, MIN, MAX y COUNT agrega los resultados", () => {
  const rules = [
    { in: "[1..10]", out: "3" },
    { in: "[5..15]", out: "7" },
  ];
  assert.equal(evaluateDmn(table({ hitPolicy: "COLLECT", aggregation: "SUM", rules }), { x: 7 }).result, 10);
  assert.equal(evaluateDmn(table({ hitPolicy: "COLLECT", aggregation: "MIN", rules }), { x: 7 }).result, 3);
  assert.equal(evaluateDmn(table({ hitPolicy: "COLLECT", aggregation: "MAX", rules }), { x: 7 }).result, 7);
  assert.equal(evaluateDmn(table({ hitPolicy: "COLLECT", aggregation: "COUNT", rules }), { x: 7 }).result, 2);
});

test("RULE ORDER devuelve todas las coincidencias en orden de tabla", () => {
  const xml = table({
    hitPolicy: "RULE ORDER",
    rules: [
      { in: "[1..10]", out: "1" },
      { in: "[20..30]", out: "9" },
      { in: "[5..15]", out: "2" },
    ],
  });
  assert.deepEqual(evaluateDmn(xml, { x: 7 }).result, [{ y: 1 }, { y: 2 }]);
});

test("OUTPUT ORDER ordena las coincidencias por outputValues", () => {
  const xml = table({
    hitPolicy: "OUTPUT ORDER",
    outputValues: '"Alta","Baja"',
    rules: [
      { in: "[1..10]", out: '"Baja"' },
      { in: "[5..15]", out: '"Alta"' },
    ],
  });
  assert.deepEqual(evaluateDmn(xml, { x: 7 }).result, [{ y: "Alta" }, { y: "Baja" }]);
});

test("una entrada ausente se avisa y solo coincide con reglas '-'", () => {
  const xml = table({ rules: [{ in: "-", out: "1" }] });
  const result = evaluateDmn(xml, {});
  assert.ok(result.warnings.some((w) => w.includes('"x"')));
  assert.deepEqual(result.result, { y: 1 });
});

test("con varias decisiones hay que indicar decisionId", () => {
  const xml = example("descuentos.dmn").replace("</definitions>", "") +
    `<decision id="Otra"><decisionTable hitPolicy="UNIQUE"><input id="i"><inputExpression><text>x</text></inputExpression></input><output id="o" name="y"/></decisionTable></decision></definitions>`;
  assert.throws(() => evaluateDmn(xml, { x: 1 }), /Indica decisionId/);
  const result = evaluateDmn(xml, { "Tipo cliente": "VIP", Importe: 1200, x: 1 }, { decisionId: "Descuento" });
  assert.equal(result.decisionId, "Descuento");
});

test("un decisionId inexistente lanza error con las opciones disponibles", () => {
  assert.throws(
    () => evaluateDmn(example("descuentos.dmn"), {}, { decisionId: "NoExiste" }),
    /Disponibles: Descuento/,
  );
});

test("una decisión sin tabla lanza error al evaluarla", () => {
  const xml = '<definitions xmlns="x"><decision id="D"/></definitions>';
  assert.throws(() => evaluateDmn(xml, {}), /no tiene decisionTable/);
});
