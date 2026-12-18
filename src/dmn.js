/**
 * Tablas de decisión DMN: carga, validación y evaluación.
 *
 * Una tabla de decisión tiene columnas de entrada, columnas de salida y reglas.
 * Cada regla indica qué valores de entrada cubre y qué resultado devuelve.
 * La "política de acierto" (hitPolicy) define qué hacer si varias reglas coinciden.
 *
 * Este módulo cubre:
 *  - `validateDmn`: errores y avisos de estructura, solapamientos entre reglas
 *    (incompatibles con UNIQUE) y huecos (combinaciones sin regla) si se dan dominios.
 *  - `evaluateDmn`: aplica una decisión a unos valores de entrada concretos.
 *
 * @module dmn
 */

import { parseXml, childrenNamed, firstChild, descendants, XmlSyntaxError } from "./xml.js";
import { parseUnaryTest, testMatches, testsIntersect, parseLiteral, splitList, FeelParseError } from "./feel.js";

/** Políticas de acierto admitidas por DMN 1.3. */
export const HIT_POLICIES = ["UNIQUE", "FIRST", "PRIORITY", "ANY", "COLLECT", "RULE ORDER", "OUTPUT ORDER"];

/** Agregaciones admitidas con COLLECT. */
export const COLLECT_AGGREGATIONS = ["SUM", "MIN", "MAX", "COUNT"];

/** Máximo de combinaciones que se comprueban al buscar huecos. */
const MAX_GAP_COMBINATIONS = 10000;

/** Error de estructura DMN. */
export class DmnError extends Error {
  constructor(message) {
    super(message);
    this.name = "DmnError";
  }
}

/**
 * Columna de entrada de una tabla.
 * @typedef {Object} DmnInput
 * @property {string} id
 * @property {string} label Etiqueta visible (si la hay).
 * @property {string} expression Expresión de entrada (texto de inputExpression).
 * @property {string} name Nombre con el que se referencian los valores: label o expression.
 */

/**
 * Columna de salida de una tabla.
 * @typedef {Object} DmnOutput
 * @property {string} id
 * @property {string} name
 * @property {Array<unknown>} values Valores admitidos y su orden de prioridad (outputValues).
 */

/**
 * Regla de una tabla.
 * @typedef {Object} DmnRule
 * @property {string} id
 * @property {number} index Posición (base 0) dentro de la tabla.
 * @property {string[]} inputs Textos de las entradas.
 * @property {string[]} outputs Textos de las salidas.
 */

/**
 * Decisión con su tabla.
 * @typedef {Object} DmnDecision
 * @property {string} id
 * @property {string} name
 * @property {boolean} hasTable
 * @property {string} hitPolicy
 * @property {string|null} aggregation
 * @property {DmnInput[]} inputs
 * @property {DmnOutput[]} outputs
 * @property {DmnRule[]} rules
 */

/**
 * Texto de un elemento como <inputEntry><text>...</text></inputEntry>.
 * @param {import('./xml.js').XmlElement|null} element
 * @returns {string}
 */
function textOf(element) {
  if (!element) return "";
  const text = firstChild(element, "text");
  return text ? text.text : element.text;
}

/**
 * Lee las decisiones de un documento DMN.
 * @param {string} xml
 * @returns {DmnDecision[]}
 * @throws {XmlSyntaxError|DmnError}
 */
export function loadDecisions(xml) {
  const root = parseXml(xml);
  if (root.localName !== "definitions") {
    throw new DmnError(`El elemento raíz debe ser definitions, no ${root.name}.`);
  }

  return childrenNamed(root, "decision").map((decision) => {
    const table = firstChild(decision, "decisionTable");
    const base = {
      id: decision.attributes.id ?? "",
      name: decision.attributes.name ?? "",
      hasTable: table !== null,
      hitPolicy: "UNIQUE",
      aggregation: null,
      inputs: [],
      outputs: [],
      rules: [],
    };
    if (!table) return base;

    base.hitPolicy = (table.attributes.hitPolicy ?? "UNIQUE").trim();
    base.aggregation = table.attributes.aggregation ?? null;

    base.inputs = childrenNamed(table, "input").map((input) => {
      const expression = textOf(firstChild(input, "inputExpression"));
      const label = input.attributes.label ?? "";
      return {
        id: input.attributes.id ?? "",
        label,
        expression,
        name: label || expression,
      };
    });

    base.outputs = childrenNamed(table, "output").map((output) => {
      const valuesElement = firstChild(output, "outputValues");
      const valuesText = valuesElement ? textOf(valuesElement) : "";
      return {
        id: output.attributes.id ?? "",
        name: output.attributes.name ?? output.attributes.label ?? "",
        values: valuesText
          ? splitList(valuesText).map((v) => {
              const literal = parseLiteral(v);
              return literal ? literal.value : v;
            })
          : [],
      };
    });

    base.rules = childrenNamed(table, "rule").map((rule, position) => ({
      id: rule.attributes.id ?? `regla-${position + 1}`,
      index: position,
      inputs: childrenNamed(rule, "inputEntry").map((e) => textOf(e)),
      outputs: childrenNamed(rule, "outputEntry").map((e) => textOf(e)),
    }));

    return base;
  });
}

/**
 * Valida una tabla DMN.
 *
 * Errores:
 *  - DMN-V001 XML mal formado o raíz incorrecta.
 *  - DMN-V002 no hay ninguna decisión.
 *  - DMN-V003 una decisión no tiene decisionTable.
 *  - DMN-V004 política de acierto desconocida, o agregación no válida.
 *  - DMN-V005 una regla tiene distinto número de entradas o salidas que las columnas.
 *  - DMN-V006 id repetido.
 *  - DMN-V007 reglas que se solapan con UNIQUE (seguro) o con ANY y salidas distintas.
 *
 * Avisos:
 *  - DMN-V008 entrada que no se puede interpretar con el subconjunto soportado.
 *  - DMN-V009 posible solapamiento (no se puede decidir con certeza).
 *  - DMN-V010 combinación de entradas sin regla (hueco), si se dan dominios.
 *  - DMN-V011 no se comprueban huecos por falta de dominio de alguna entrada.
 *  - DMN-V012 la tabla no tiene reglas.
 *
 * @param {string} xml
 * @param {{domains?: Record<string, Array<string|number|boolean>>}} [options]
 *   Valores posibles de cada entrada (por nombre), para comprobar huecos.
 * @returns {{valid:boolean, errors:object[], warnings:object[], stats:{decisions:number, rules:number}, decisions:object[]}}
 */
export function validateDmn(xml, options = {}) {
  const errors = [];
  const warnings = [];
  const decisionReport = [];
  const stats = { decisions: 0, rules: 0 };
  const result = () => ({ valid: errors.length === 0, errors, warnings, stats, decisions: decisionReport });

  let decisions;
  let root;
  try {
    root = parseXml(xml);
    decisions = loadDecisions(xml);
  } catch (error) {
    const code = "DMN-V001";
    const message = error instanceof XmlSyntaxError ? `XML mal formado: ${error.message}` : error.message;
    errors.push({ code, severity: "error", message });
    return result();
  }

  // Ids repetidos en todo el documento.
  const seen = new Map();
  for (const element of [root, ...descendants(root)]) {
    const id = element.attributes.id;
    if (id === undefined) continue;
    if (seen.has(id)) {
      errors.push({ code: "DMN-V006", severity: "error", elementId: id, message: `Identificador duplicado "${id}".` });
    } else {
      seen.set(id, true);
    }
  }

  if (decisions.length === 0) {
    errors.push({ code: "DMN-V002", severity: "error", message: "No se encontró ningún elemento decision." });
    return result();
  }
  stats.decisions = decisions.length;

  for (const decision of decisions) {
    const label = decision.id || decision.name || "(sin id)";
    if (!decision.hasTable) {
      errors.push({
        code: "DMN-V003",
        severity: "error",
        elementId: decision.id,
        message: `La decisión "${label}" no tiene decisionTable.`,
      });
      decisionReport.push({ id: decision.id, name: decision.name, hitPolicy: null, rules: 0, overlaps: [], gaps: null });
      continue;
    }

    stats.rules += decision.rules.length;
    const report = { id: decision.id, name: decision.name, hitPolicy: decision.hitPolicy, rules: decision.rules.length, overlaps: [], gaps: null };
    decisionReport.push(report);

    if (!HIT_POLICIES.includes(decision.hitPolicy)) {
      errors.push({
        code: "DMN-V004",
        severity: "error",
        elementId: decision.id,
        message: `La decisión "${label}" usa la política "${decision.hitPolicy}", que no existe. Valores admitidos: ${HIT_POLICIES.join(", ")}.`,
      });
    }
    if (decision.aggregation !== null && !COLLECT_AGGREGATIONS.includes(decision.aggregation)) {
      errors.push({
        code: "DMN-V004",
        severity: "error",
        elementId: decision.id,
        message: `La agregación "${decision.aggregation}" de "${label}" no es válida. Valores admitidos: ${COLLECT_AGGREGATIONS.join(", ")}.`,
      });
    }

    if (decision.rules.length === 0) {
      warnings.push({ code: "DMN-V012", severity: "warning", elementId: decision.id, message: `La tabla de "${label}" no tiene reglas.` });
      continue;
    }

    // Cada regla debe tener una entrada por columna de entrada y una salida por columna de salida.
    let shapeOk = true;
    for (const rule of decision.rules) {
      if (rule.inputs.length !== decision.inputs.length) {
        shapeOk = false;
        errors.push({
          code: "DMN-V005",
          severity: "error",
          elementId: rule.id,
          message: `La regla "${rule.id}" tiene ${rule.inputs.length} entradas y la tabla tiene ${decision.inputs.length} columnas de entrada.`,
        });
      }
      if (rule.outputs.length !== decision.outputs.length) {
        shapeOk = false;
        errors.push({
          code: "DMN-V005",
          severity: "error",
          elementId: rule.id,
          message: `La regla "${rule.id}" tiene ${rule.outputs.length} salidas y la tabla tiene ${decision.outputs.length} columnas de salida.`,
        });
      }
    }
    if (!shapeOk) continue;

    // Interpreta las entradas. Las no soportadas quedan como null (desconocidas).
    const tests = decision.rules.map((rule) =>
      rule.inputs.map((text) => {
        try {
          return parseUnaryTest(text);
        } catch (error) {
          if (!(error instanceof FeelParseError)) throw error;
          warnings.push({
            code: "DMN-V008",
            severity: "warning",
            elementId: rule.id,
            message: `La regla "${rule.id}" tiene una entrada no soportada: ${error.message}.`,
          });
          return null;
        }
      }),
    );

    // Solapamientos entre reglas.
    for (let i = 0; i < decision.rules.length; i++) {
      for (let j = i + 1; j < decision.rules.length; j++) {
        const certainty = overlapCertainty(tests[i], tests[j]);
        if (certainty === null) continue;
        const a = decision.rules[i];
        const b = decision.rules[j];
        report.overlaps.push({ rules: [a.id, b.id], certainty });

        const sameOutput = JSON.stringify(a.outputs) === JSON.stringify(b.outputs);
        if (decision.hitPolicy === "UNIQUE") {
          if (certainty === "definite") {
            errors.push({
              code: "DMN-V007",
              severity: "error",
              elementId: b.id,
              message: `Las reglas "${a.id}" y "${b.id}" se solapan y la política UNIQUE exige una sola regla por caso.`,
            });
          } else {
            warnings.push({
              code: "DMN-V009",
              severity: "warning",
              elementId: b.id,
              message: `Posible solapamiento entre "${a.id}" y "${b.id}" con política UNIQUE: no se puede confirmar.`,
            });
          }
        } else if (decision.hitPolicy === "ANY" && !sameOutput) {
          if (certainty === "definite") {
            errors.push({
              code: "DMN-V007",
              severity: "error",
              elementId: b.id,
              message: `Las reglas "${a.id}" y "${b.id}" se solapan con salidas distintas, y ANY exige el mismo resultado.`,
            });
          } else {
            warnings.push({
              code: "DMN-V009",
              severity: "warning",
              elementId: b.id,
              message: `Posible solapamiento con salidas distintas entre "${a.id}" y "${b.id}" con política ANY.`,
            });
          }
        }
      }
    }

    // Huecos: solo si se indican los valores posibles de cada entrada.
    report.gaps = findGaps(decision, tests, options.domains ?? {}, warnings);
    if (report.gaps && report.gaps.length > 0) {
      for (const combination of report.gaps.slice(0, 20)) {
        warnings.push({
          code: "DMN-V010",
          severity: "warning",
          message: `Ninguna regla de "${label}" cubre la combinación ${JSON.stringify(combination)}.`,
        });
      }
    }
  }

  return result();
}

/**
 * Certeza del solapamiento entre dos reglas.
 * @param {Array<object|null>} a Tests de la regla A (null = no interpretable).
 * @param {Array<object|null>} b
 * @returns {"definite"|"possible"|null} null si no se solapan.
 */
function overlapCertainty(a, b) {
  let unknown = false;
  for (let c = 0; c < a.length; c++) {
    if (a[c] === null || b[c] === null) {
      unknown = true;
      continue;
    }
    const result = testsIntersect(a[c], b[c]);
    if (result === false) return null;
    if (result === null) unknown = true;
  }
  return unknown ? "possible" : "definite";
}

/**
 * Busca combinaciones de valores (de los dominios dados) que no cubre ninguna regla.
 * @returns {Array<Record<string, unknown>>|null} null si no se pudo comprobar.
 */
function findGaps(decision, tests, domains, warnings) {
  const names = decision.inputs.map((i) => i.name);
  const missing = names.filter((n) => !Array.isArray(domains[n]));
  if (missing.length > 0) {
    warnings.push({
      code: "DMN-V011",
      severity: "warning",
      elementId: decision.id,
      message: `No se comprueban huecos en "${decision.id}": falta el dominio de ${missing.join(", ")}.`,
    });
    return null;
  }
  if (tests.some((row) => row.some((t) => t === null))) return null;

  const size = names.reduce((acc, n) => acc * domains[n].length, 1);
  if (size > MAX_GAP_COMBINATIONS) {
    warnings.push({
      code: "DMN-V011",
      severity: "warning",
      elementId: decision.id,
      message: `No se comprueban huecos en "${decision.id}": ${size} combinaciones superan el límite de ${MAX_GAP_COMBINATIONS}.`,
    });
    return null;
  }

  const gaps = [];
  const current = {};
  const explore = (col) => {
    if (col === names.length) {
      const values = names.map((n) => current[n]);
      const covered = tests.some((row) => row.every((t, c) => testMatches(t, values[c])));
      if (!covered) gaps.push({ ...current });
      return;
    }
    for (const value of domains[names[col]]) {
      current[names[col]] = value;
      explore(col + 1);
    }
  };
  explore(0);
  return gaps;
}

/**
 * Resultado de evaluar una decisión.
 * @typedef {Object} EvaluationResult
 * @property {string} decisionId
 * @property {string} decisionName
 * @property {string} hitPolicy
 * @property {string[]} matchedRules Ids de las reglas que coinciden, en orden de tabla.
 * @property {unknown} result Salida de la decisión: objeto (una regla) o lista (varias).
 * @property {string[]} warnings
 */

/**
 * Evalúa una decisión DMN con unos valores de entrada.
 *
 * Según la política de acierto:
 *  - UNIQUE: exactamente una regla debe coincidir; si coinciden varias, lanza error.
 *  - FIRST: devuelve la primera coincidencia.
 *  - PRIORITY: devuelve la coincidencia con mayor prioridad según outputValues.
 *  - ANY: todas las coincidencias deben dar el mismo resultado; devuelve el primero.
 *  - COLLECT: devuelve la lista de resultados, o la agregación indicada (SUM, MIN, MAX, COUNT).
 *  - RULE ORDER: lista en orden de tabla.
 *  - OUTPUT ORDER: lista ordenada según outputValues.
 *
 * @param {string} xml
 * @param {Record<string, unknown>} inputs Valores de entrada, por nombre de columna.
 * @param {{decisionId?: string}} [options]
 * @returns {EvaluationResult}
 * @throws {DmnError} Si la decisión no existe, es ambigua o viola su política.
 */
export function evaluateDmn(xml, inputs, options = {}) {
  const decisions = loadDecisions(xml);
  if (decisions.length === 0) throw new DmnError("No se encontró ningún elemento decision.");

  let decision;
  if (options.decisionId) {
    decision = decisions.find((d) => d.id === options.decisionId);
    if (!decision) {
      throw new DmnError(`No existe una decisión con id "${options.decisionId}". Disponibles: ${decisions.map((d) => d.id).join(", ")}.`);
    }
  } else if (decisions.length === 1) {
    decision = decisions[0];
  } else {
    throw new DmnError(`El documento tiene ${decisions.length} decisiones. Indica decisionId: ${decisions.map((d) => d.id).join(", ")}.`);
  }

  if (!decision.hasTable) throw new DmnError(`La decisión "${decision.id}" no tiene decisionTable.`);
  if (!HIT_POLICIES.includes(decision.hitPolicy)) {
    throw new DmnError(`Política de acierto desconocida: "${decision.hitPolicy}".`);
  }

  const warnings = [];
  for (const input of decision.inputs) {
    if (!(input.name in inputs)) warnings.push(`Falta el valor de la entrada "${input.name}".`);
  }

  // Aplica cada regla: todas sus entradas deben cumplirse.
  const matches = [];
  for (const rule of decision.rules) {
    const ok = decision.inputs.every((input, c) => {
      const test = parseRuleTest(rule, c);
      const value = inputs[input.name];
      return testMatches(test, value);
    });
    if (ok) matches.push(rule);
  }

  // Convierte las celdas de salida de una regla en { nombreSalida: valor }.
  // Los literales (números, booleanos, cadenas) se convierten a su tipo; el resto se deja como texto.
  const outputsOf = (rule) => {
    const out = {};
    decision.outputs.forEach((o, c) => {
      const cell = rule.outputs[c] ?? "";
      const literal = parseLiteral(cell);
      out[o.name] = literal ? literal.value : cell;
    });
    return out;
  };

  const base = {
    decisionId: decision.id,
    decisionName: decision.name,
    hitPolicy: decision.hitPolicy,
    matchedRules: matches.map((r) => r.id),
    warnings,
  };

  switch (decision.hitPolicy) {
    case "UNIQUE": {
      if (matches.length > 1) {
        throw new DmnError(`La política UNIQUE se viola: coinciden ${matches.length} reglas (${base.matchedRules.join(", ")}).`);
      }
      return { ...base, result: matches.length === 1 ? outputsOf(matches[0]) : null };
    }
    case "FIRST":
      return { ...base, result: matches.length ? outputsOf(matches[0]) : null };
    case "PRIORITY": {
      const ranked = rankByOutputValues(matches, decision, outputsOf);
      return { ...base, result: ranked.length ? ranked[0] : null };
    }
    case "ANY": {
      if (matches.length === 0) return { ...base, result: null };
      const first = JSON.stringify(outputsOf(matches[0]));
      if (matches.some((r) => JSON.stringify(outputsOf(r)) !== first)) {
        throw new DmnError("La política ANY se viola: las reglas que coinciden dan resultados distintos.");
      }
      return { ...base, result: outputsOf(matches[0]) };
    }
    case "COLLECT": {
      const values = matches.map(outputsOf);
      return { ...base, result: aggregate(values, decision) };
    }
    case "OUTPUT ORDER":
      return { ...base, result: rankByOutputValues(matches, decision, outputsOf) };
    default: // RULE ORDER
      return { ...base, result: matches.map(outputsOf) };
  }
}

/**
 * Test de una celda de una regla, interpretado. Las celdas no interpretables
 * no coinciden nunca al evaluar, pero se avisan en la validación.
 */
function parseRuleTest(rule, column) {
  try {
    return parseUnaryTest(rule.inputs[column]);
  } catch (error) {
    if (error instanceof FeelParseError) return { kind: "values", values: [] };
    throw error;
  }
}

/**
 * Ordena las coincidencias según la posición de su salida en outputValues.
 * Si la salida no tiene outputValues, se mantiene el orden de la tabla.
 */
function rankByOutputValues(matches, decision, outputsOf) {
  const ranked = matches.map((rule) => ({ rule, out: outputsOf(rule), rank: Infinity }));
  const outputWithValues = decision.outputs.find((o) => o.values.length > 0);
  if (outputWithValues) {
    for (const item of ranked) {
      const position = outputWithValues.values.indexOf(item.out[outputWithValues.name]);
      item.rank = position === -1 ? Infinity : position;
    }
  }
  ranked.sort((a, b) => a.rank - b.rank || a.rule.index - b.rule.index);
  return ranked.map((item) => item.out);
}

/**
 * Agrega los resultados de COLLECT con la agregación indicada.
 * Sin agregación devuelve la lista completa.
 */
function aggregate(values, decision) {
  if (decision.aggregation === null) return values;
  const name = decision.outputs[0]?.name;
  const numbers = values.map((v) => v[name]).filter((v) => typeof v === "number");
  switch (decision.aggregation) {
    case "SUM":
      return numbers.reduce((a, b) => a + b, 0);
    case "MIN":
      return numbers.length ? Math.min(...numbers) : null;
    case "MAX":
      return numbers.length ? Math.max(...numbers) : null;
    case "COUNT":
      return values.length;
    default:
      return values;
  }
}
