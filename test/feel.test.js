/**
 * Pruebas del subconjunto de FEEL usado en las entradas de tablas DMN.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseUnaryTest, testMatches, testsIntersect, parseLiteral, splitList, FeelParseError } from "../src/feel.js";

test("parseLiteral reconoce números, booleanos y cadenas", () => {
  assert.deepEqual(parseLiteral("42"), { value: 42 });
  assert.deepEqual(parseLiteral("-3.5"), { value: -3.5 });
  assert.deepEqual(parseLiteral("true"), { value: true });
  assert.deepEqual(parseLiteral('"VIP"'), { value: "VIP" });
  assert.equal(parseLiteral("hola sin comillas"), null);
});

test("splitList no corta dentro de comillas ni de intervalos", () => {
  assert.deepEqual(splitList('"a, b", [1..2], 3'), ['"a, b"', "[1..2]", "3"]);
});

test("la celda vacía o '-' acepta cualquier valor", () => {
  assert.deepEqual(parseUnaryTest(""), { kind: "any" });
  assert.deepEqual(parseUnaryTest("-"), { kind: "any" });
  assert.equal(testMatches(parseUnaryTest("-"), "lo que sea"), true);
});

test("comparaciones numéricas", () => {
  const menorQue = parseUnaryTest("< 10");
  assert.equal(testMatches(menorQue, 9), true);
  assert.equal(testMatches(menorQue, 10), false);

  const mayorIgual = parseUnaryTest(">= 10");
  assert.equal(testMatches(mayorIgual, 10), true);
  assert.equal(testMatches(mayorIgual, 9.99), false);

  assert.equal(testMatches(parseUnaryTest("> 0"), 0), false);
  assert.equal(testMatches(parseUnaryTest("<= 0"), 0), true);
});

test("el operador = y un literal son equivalentes", () => {
  assert.equal(testMatches(parseUnaryTest('= "VIP"'), "VIP"), true);
  assert.equal(testMatches(parseUnaryTest('"VIP"'), "VIP"), true);
  assert.equal(testMatches(parseUnaryTest('"VIP"'), "Estándar"), false);
});

test("intervalos abiertos y cerrados", () => {
  const cerrado = parseUnaryTest("[1..10]");
  assert.equal(testMatches(cerrado, 1), true);
  assert.equal(testMatches(cerrado, 10), true);
  assert.equal(testMatches(cerrado, 11), false);

  const abierto = parseUnaryTest("(1..10)");
  assert.equal(testMatches(abierto, 1), false);
  assert.equal(testMatches(abierto, 5), true);
  assert.equal(testMatches(abierto, 10), false);
});

test("listas con comas mezclan valores e intervalos", () => {
  const lista = parseUnaryTest('"A", "B", [10..20]');
  assert.equal(lista.kind, "union");
  assert.equal(testMatches(lista, "B"), true);
  assert.equal(testMatches(lista, 15), true);
  assert.equal(testMatches(lista, "C"), false);
});

test("negación con not()", () => {
  const negada = parseUnaryTest('not("A", "B")');
  assert.equal(testMatches(negada, "C"), true);
  assert.equal(testMatches(negada, "A"), false);
});

test("una valor de tipo distinto no coincide con un intervalo", () => {
  assert.equal(testMatches(parseUnaryTest("[1..10]"), "5"), false);
});

test("expresiones no soportadas lanzan FeelParseError", () => {
  assert.throws(() => parseUnaryTest("date(\"2026-01-01\")"), FeelParseError);
  assert.throws(() => parseUnaryTest("< \"texto\""), FeelParseError);
  assert.throws(() => parseUnaryTest("[10..1]"), FeelParseError);
});

test("testsIntersect: intervalos que se solapan y que no", () => {
  assert.equal(testsIntersect(parseUnaryTest(">= 1000"), parseUnaryTest(">= 500")), true);
  assert.equal(testsIntersect(parseUnaryTest("< 1000"), parseUnaryTest(">= 1000")), false);
  // Los extremos cuentan: [1..5] y (5..9] no comparten ningún punto.
  assert.equal(testsIntersect(parseUnaryTest("[1..5]"), parseUnaryTest("(5..9]")), false);
  assert.equal(testsIntersect(parseUnaryTest("[1..5]"), parseUnaryTest("[5..9]")), true);
});

test("testsIntersect: valores discretos", () => {
  assert.equal(testsIntersect(parseUnaryTest('"VIP"'), parseUnaryTest('"VIP", "Premium"')), true);
  assert.equal(testsIntersect(parseUnaryTest('"VIP"'), parseUnaryTest('"Estándar"')), false);
  assert.equal(testsIntersect(parseUnaryTest("5"), parseUnaryTest("[1..10]")), true);
  assert.equal(testsIntersect(parseUnaryTest("50"), parseUnaryTest("[1..10]")), false);
});

test("testsIntersect: any siempre solapa y la negación no se decide", () => {
  assert.equal(testsIntersect(parseUnaryTest("-"), parseUnaryTest('"A"')), true);
  assert.equal(testsIntersect(parseUnaryTest('not("A")'), parseUnaryTest('"B"')), null);
});
