/**
 * Pruebas de validación de tablas DMN: estructura, políticas, solapamientos y huecos.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateDmn, loadDecisions } from "../src/dmn.js";

const example = (name) => readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");

/**
 * Construye una tabla DMN mínima para pruebas concretas.
 * @param {{hitPolicy?: string, inputs?: string[], outputs?: string[], rules: Array<{in: string[], out: string[]}>, aggregation?: string}} spec
 */
function table({ hitPolicy = "UNIQUE", aggregation, inputs = ["x"], outputs = ["y"], rules }) {
  const agg = aggregation ? ` aggregation="${aggregation}"` : "";
  const ins = inputs
    .map((name, i) => `<input id="i${i}" label="${name}"><inputExpression><text>${name}</text></inputExpression></input>`)
    .join("");
  const outs = outputs.map((name, i) => `<output id="o${i}" name="${name}"/>`).join("");
  const rs = rules
    .map(
      (r, n) =>
        `<rule id="R${n + 1}">` +
        r.in.map((t, i) => `<inputEntry id="R${n + 1}i${i}"><text>${t}</text></inputEntry>`).join("") +
        r.out.map((t, i) => `<outputEntry id="R${n + 1}o${i}"><text>${t}</text></outputEntry>`).join("") +
        `</rule>`,
    )
    .join("");
  return (
    `<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="D">` +
    `<decision id="Dec" name="Decisión"><decisionTable id="T" hitPolicy="${hitPolicy}"${agg}>` +
    ins +
    outs +
    rs +
    `</decisionTable></decision></definitions>`
  );
}

test("la tabla de ejemplo descuentos.dmn es válida y sin solapamientos", () => {
  const result = validateDmn(example("descuentos.dmn"));
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  // Sin dominios, el único aviso esperado es que no se comprueban huecos.
  assert.ok(result.warnings.every((w) => w.code === "DMN-V011"), JSON.stringify(result.warnings));
  assert.deepEqual(result.stats, { decisions: 1, rules: 4 });
  assert.deepEqual(result.decisions[0].overlaps, []);
});

test("descuentos-solapado.dmn produce errores de solapamiento con UNIQUE", () => {
  const result = validateDmn(example("descuentos-solapado.dmn"));
  assert.equal(result.valid, false);
  const overlaps = result.errors.filter((e) => e.code === "DMN-V007");
  assert.equal(overlaps.length, 2, "R1-R3 y R2-R3");
  assert.deepEqual(result.decisions[0].overlaps.map((o) => o.rules), [
    ["R1", "R3"],
    ["R2", "R3"],
  ]);
});

test("un XML roto produce DMN-V001", () => {
  const result = validateDmn("<definitions>");
  assert.equal(result.errors[0].code, "DMN-V001");
});

test("una raíz que no es definitions produce DMN-V001", () => {
  const result = validateDmn("<otra/>");
  assert.equal(result.errors[0].code, "DMN-V001");
});

test("sin decisiones produce DMN-V002", () => {
  const result = validateDmn('<definitions xmlns="x"/>');
  assert.equal(result.errors[0].code, "DMN-V002");
});

test("una decisión sin decisionTable produce DMN-V003", () => {
  const xml = '<definitions xmlns="x"><decision id="D"/></definitions>';
  assert.equal(validateDmn(xml).errors[0].code, "DMN-V003");
});

test("una política desconocida produce DMN-V004", () => {
  const xml = table({ hitPolicy: "MAYBE", rules: [{ in: ["-"], out: ["1"] }] });
  assert.ok(validateDmn(xml).errors.some((e) => e.code === "DMN-V004"));
});

test("una agregación no válida produce DMN-V004", () => {
  const xml = table({ hitPolicy: "COLLECT", aggregation: "AVG", rules: [{ in: ["-"], out: ["1"] }] });
  assert.ok(validateDmn(xml).errors.some((e) => e.code === "DMN-V004"));
});

test("una regla con menos entradas que columnas produce DMN-V005", () => {
  const xml = table({ inputs: ["x", "z"], rules: [{ in: ["-"], out: ["1"] }] });
  assert.ok(validateDmn(xml).errors.some((e) => e.code === "DMN-V005"));
});

test("una regla con más salidas que columnas produce DMN-V005", () => {
  const xml = table({ rules: [{ in: ["-"], out: ["1", "2"] }] });
  assert.ok(validateDmn(xml).errors.some((e) => e.code === "DMN-V005"));
});

test("ids repetidos en el documento producen DMN-V006", () => {
  const xml = table({ rules: [{ in: ["-"], out: ["1"] }] }).replace('id="R1o0"', 'id="R1i0"');
  assert.ok(validateDmn(xml).errors.some((e) => e.code === "DMN-V006"));
});

test("con ANY, reglas solapadas con el mismo resultado no son error", () => {
  const xml = table({
    hitPolicy: "ANY",
    rules: [
      { in: ["[1..10]"], out: ["1"] },
      { in: ["[5..15]"], out: ["1"] },
    ],
  });
  assert.equal(validateDmn(xml).valid, true);
});

test("con ANY, reglas solapadas con distinto resultado producen DMN-V007", () => {
  const xml = table({
    hitPolicy: "ANY",
    rules: [
      { in: ["[1..10]"], out: ["1"] },
      { in: ["[5..15]"], out: ["2"] },
    ],
  });
  assert.ok(validateDmn(xml).errors.some((e) => e.code === "DMN-V007"));
});

test("con FIRST o COLLECT, los solapamientos no son error", () => {
  for (const hitPolicy of ["FIRST", "COLLECT"]) {
    const xml = table({
      hitPolicy,
      rules: [
        { in: ["[1..10]"], out: ["1"] },
        { in: ["[5..15]"], out: ["2"] },
      ],
    });
    assert.equal(validateDmn(xml).valid, true, hitPolicy);
  }
});

test("una entrada no soportada genera DMN-V008 y solapamiento posible DMN-V009", () => {
  const xml = table({
    rules: [
      { in: ['date("2026-01-01")'], out: ["1"] },
      { in: ["-"], out: ["2"] },
    ],
  });
  const result = validateDmn(xml);
  assert.ok(result.warnings.some((w) => w.code === "DMN-V008"));
  assert.ok(result.warnings.some((w) => w.code === "DMN-V009"));
  assert.equal(result.decisions[0].overlaps[0].certainty, "possible");
});

test("sin dominios no se comprueban huecos y se avisa (DMN-V011)", () => {
  const result = validateDmn(example("descuentos.dmn"));
  assert.ok(result.warnings.some((w) => w.code === "DMN-V011"));
  assert.equal(result.decisions[0].gaps, null);
});

test("con dominios completos y cubiertos no hay huecos", () => {
  const result = validateDmn(example("descuentos.dmn"), {
    domains: {
      "Tipo cliente": ["VIP", "Estándar"],
      Importe: [0, 500, 999, 1000, 5000],
    },
  });
  assert.deepEqual(result.decisions[0].gaps, []);
  assert.ok(!result.warnings.some((w) => w.code === "DMN-V010"));
});

test("un valor de dominio sin regla se reporta como hueco (DMN-V010)", () => {
  const result = validateDmn(example("descuentos.dmn"), {
    domains: {
      "Tipo cliente": ["VIP", "Estándar", "Empresa"],
      Importe: [500, 1500],
    },
  });
  assert.equal(result.decisions[0].gaps.length, 2);
  assert.deepEqual(result.decisions[0].gaps[0], { "Tipo cliente": "Empresa", Importe: 500 });
  assert.ok(result.warnings.some((w) => w.code === "DMN-V010"));
});

test("un dominio demasiado grande no se comprueba (DMN-V011)", () => {
  const big = Array.from({ length: 200 }, (_, i) => i);
  const result = validateDmn(example("descuentos.dmn"), {
    domains: { "Tipo cliente": big, Importe: big },
  });
  assert.equal(result.decisions[0].gaps, null);
  assert.ok(result.warnings.some((w) => w.code === "DMN-V011" && w.message.includes("límite")));
});

test("loadDecisions expone entradas, salidas y reglas", () => {
  const [decision] = loadDecisions(example("descuentos.dmn"));
  assert.equal(decision.id, "Descuento");
  assert.equal(decision.hitPolicy, "UNIQUE");
  assert.equal(decision.inputs[0].name, "Tipo cliente");
  assert.equal(decision.outputs[0].name, "Descuento");
  assert.equal(decision.rules.length, 4);
  assert.equal(decision.rules[0].inputs[0], '"VIP"');
});
