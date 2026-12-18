/**
 * Subconjunto de FEEL (Friendly Enough Expression Language) para las entradas
 * de las tablas de decisión DMN ("unary tests").
 *
 * Soporta:
 *  - "-" o vacío: cualquier valor.
 *  - Comparaciones: "< 5", "<= 5", "> 5", ">= 5", "= 5".
 *  - Intervalos: "[1..10]" (cerrado), "(1..10)" (abierto), y mixtos "[1..10)".
 *  - Literales: números ("42", "-3.5"), booleanos ("true", "false") y cadenas entre comillas ("\"VIP\"").
 *  - Listas separadas por comas: "\"A\", \"B\", [10..20]".
 *  - Negación: "not(\"A\", \"B\")".
 *
 * Lo que no soporta (lanza FeelParseError): fechas, funciones, contextos y expresiones
 * aritméticas. Las entradas no soportadas se reportan como avisos, no como errores.
 *
 * Cada test se representa como un objeto con `kind`:
 *  - { kind: "any" }
 *  - { kind: "values", values: [...] }
 *  - { kind: "range", lo, loIncl, hi, hiIncl }   (lo/hi pueden ser ±Infinity)
 *  - { kind: "union", parts: [...] }
 *  - { kind: "not", tests: [...] }
 *
 * @module feel
 */

/** Error al interpretar una entrada de tabla de decisión. */
export class FeelParseError extends Error {
  constructor(message) {
    super(message);
    this.name = "FeelParseError";
  }
}

const NUMBER_RE = /^-?\d+(?:\.\d+)?$/;

/**
 * Interpreta un literal: número, booleano o cadena entre comillas.
 * @param {string} text
 * @returns {{value: number|boolean|string}|null} null si no es un literal.
 */
export function parseLiteral(text) {
  const t = text.trim();
  if (NUMBER_RE.test(t)) return { value: Number(t) };
  if (t === "true") return { value: true };
  if (t === "false") return { value: false };
  const quoted = /^"(.*)"$/s.exec(t);
  if (quoted) return { value: quoted[1] };
  return null;
}

/**
 * Divide un texto por comas que estén fuera de comillas y de paréntesis o corchetes.
 * @param {string} text
 * @returns {string[]}
 */
export function splitList(text) {
  const parts = [];
  let depth = 0;
  let inQuotes = false;
  let current = "";
  for (const c of text) {
    if (c === '"') inQuotes = !inQuotes;
    if (!inQuotes) {
      if (c === "(" || c === "[") depth++;
      if (c === ")" || c === "]") depth--;
      if (c === "," && depth === 0) {
        parts.push(current.trim());
        current = "";
        continue;
      }
    }
    current += c;
  }
  parts.push(current.trim());
  return parts;
}

/**
 * Interpreta una parte individual (sin comas de nivel superior).
 * @param {string} part
 * @returns {object} Test.
 */
function parsePart(part) {
  const comparison = /^(<=|>=|<|>|=)\s*(.+)$/.exec(part);
  if (comparison) {
    const literal = parseLiteral(comparison[2]);
    if (!literal) throw new FeelParseError(`Valor no válido en "${part}"`);
    const op = comparison[1];
    if (op === "=") return { kind: "values", values: [literal.value] };
    if (typeof literal.value !== "number") {
      throw new FeelParseError(`El operador "${op}" solo admite números: "${part}"`);
    }
    const v = literal.value;
    switch (op) {
      case "<":
        return { kind: "range", lo: -Infinity, loIncl: false, hi: v, hiIncl: false };
      case "<=":
        return { kind: "range", lo: -Infinity, loIncl: false, hi: v, hiIncl: true };
      case ">":
        return { kind: "range", lo: v, loIncl: false, hi: Infinity, hiIncl: false };
      default: // ">="
        return { kind: "range", lo: v, loIncl: true, hi: Infinity, hiIncl: false };
    }
  }

  const interval = /^([[(])\s*(-?\d+(?:\.\d+)?)\s*\.\.\s*(-?\d+(?:\.\d+)?)\s*([\])])$/.exec(part);
  if (interval) {
    const lo = Number(interval[2]);
    const hi = Number(interval[3]);
    if (lo > hi) throw new FeelParseError(`Intervalo vacío: "${part}"`);
    return {
      kind: "range",
      lo,
      loIncl: interval[1] === "[",
      hi,
      hiIncl: interval[4] === "]",
    };
  }

  const literal = parseLiteral(part);
  if (literal) return { kind: "values", values: [literal.value] };

  throw new FeelParseError(`Expresión no soportada: "${part}"`);
}

/**
 * Interpreta una entrada de tabla de decisión.
 * @param {string} text
 * @returns {object} Test (ver la descripción del módulo).
 * @throws {FeelParseError}
 *
 * @example
 * parseUnaryTest('"VIP", "Premium"'); // { kind: "union", parts: [...] }
 */
export function parseUnaryTest(text) {
  const t = (text ?? "").trim();
  if (t === "" || t === "-") return { kind: "any" };

  const negation = /^not\((.*)\)$/s.exec(t);
  if (negation) {
    return { kind: "not", tests: splitList(negation[1]).map(parsePart) };
  }

  const parts = splitList(t).map(parsePart);
  return parts.length === 1 ? parts[0] : { kind: "union", parts };
}

/**
 * ¿El valor cumple el test?
 * @param {object} test
 * @param {unknown} value Valor de entrada (número, texto o booleano).
 * @returns {boolean}
 */
export function testMatches(test, value) {
  switch (test.kind) {
    case "any":
      return true;
    case "values":
      return test.values.some((v) => v === value);
    case "range":
      return typeof value === "number" && inRange(test, value);
    case "union":
      return test.parts.some((part) => testMatches(part, value));
    case "not":
      return !test.tests.some((t) => testMatches(t, value));
    default:
      return false;
  }
}

/** ¿El número está dentro del intervalo? */
function inRange(range, v) {
  const aboveLo = range.loIncl ? v >= range.lo : v > range.lo;
  const belowHi = range.hiIncl ? v <= range.hi : v < range.hi;
  return aboveLo && belowHi;
}

/** ¿Dos intervalos numéricos tienen algún punto en común? */
function rangesOverlap(a, b) {
  // Límite inferior: el más alto de los dos.
  let lo;
  let loIncl;
  if (a.lo > b.lo) {
    lo = a.lo;
    loIncl = a.loIncl;
  } else if (a.lo < b.lo) {
    lo = b.lo;
    loIncl = b.loIncl;
  } else {
    lo = a.lo;
    loIncl = a.loIncl && b.loIncl;
  }
  // Límite superior: el más bajo de los dos.
  let hi;
  let hiIncl;
  if (a.hi < b.hi) {
    hi = a.hi;
    hiIncl = a.hiIncl;
  } else if (a.hi > b.hi) {
    hi = b.hi;
    hiIncl = b.hiIncl;
  } else {
    hi = a.hi;
    hiIncl = a.hiIncl && b.hiIncl;
  }
  return lo < hi || (lo === hi && loIncl && hiIncl);
}

/**
 * ¿Pueden dos tests aceptar algún valor común?
 * @param {object} a
 * @param {object} b
 * @returns {boolean|null} true si sí, false si no, null si no se puede determinar.
 */
export function testsIntersect(a, b) {
  if (a.kind === "any" || b.kind === "any") return true;
  // La negación no se puede enumerar con este subconjunto: no se decide.
  if (a.kind === "not" || b.kind === "not") return null;

  if (a.kind === "union" || b.kind === "union") {
    const left = a.kind === "union" ? a.parts : [a];
    const right = b.kind === "union" ? b.parts : [b];
    const results = left.flatMap((l) => right.map((r) => testsIntersect(l, r)));
    if (results.includes(true)) return true;
    if (results.every((r) => r === false)) return false;
    return null;
  }

  if (a.kind === "values" && b.kind === "values") {
    return a.values.some((v) => b.values.includes(v));
  }
  if (a.kind === "values" && b.kind === "range") {
    return a.values.some((v) => typeof v === "number" && inRange(b, v));
  }
  if (a.kind === "range" && b.kind === "values") {
    return b.values.some((v) => typeof v === "number" && inRange(a, v));
  }
  return rangesOverlap(a, b);
}
