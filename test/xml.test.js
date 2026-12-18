/**
 * Pruebas del parser XML mínimo.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseXml, XmlSyntaxError, decodeEntities, childrenNamed, firstChild, descendants } from "../src/xml.js";

test("parsea elementos anidados con su texto y atributos", () => {
  const root = parseXml('<a id="1"><b nombre="x">hola</b><c/></a>');
  assert.equal(root.localName, "a");
  assert.equal(root.attributes.id, "1");
  assert.equal(root.children.length, 2);
  assert.equal(root.children[0].text, "hola");
  assert.equal(root.children[0].attributes.nombre, "x");
  assert.equal(root.children[1].localName, "c");
  assert.deepEqual(root.children[1].children, []);
});

test("separa el prefijo de espacio de nombres en localName", () => {
  const root = parseXml('<bpmn:definitions xmlns:bpmn="urn:x"><bpmn:process id="P"/></bpmn:definitions>');
  assert.equal(root.name, "bpmn:definitions");
  assert.equal(root.localName, "definitions");
  assert.equal(root.children[0].localName, "process");
});

test("acepta comillas simples y dobles en los atributos", () => {
  const root = parseXml("<a x='uno' y=\"dos\"/>");
  assert.equal(root.attributes.x, "uno");
  assert.equal(root.attributes.y, "dos");
});

test("ignora declaración, comentarios y DOCTYPE", () => {
  const xml = `<?xml version="1.0"?>
<!DOCTYPE a [ <!ELEMENT a ANY> ]>
<!-- comentario -->
<a><!-- otro --><b/></a>`;
  const root = parseXml(xml);
  assert.equal(root.localName, "a");
  assert.equal(root.children.length, 1);
});

test("decodifica entidades predefinidas y numéricas", () => {
  assert.equal(decodeEntities("&lt;&gt;&amp;&quot;&apos;"), `<>&"'`);
  assert.equal(decodeEntities("&#65;&#x42;"), "AB");
  assert.equal(decodeEntities("&desconocida;"), "&desconocida;");
  const root = parseXml("<a>&gt;= 5</a>");
  assert.equal(root.text, ">= 5");
});

test("conserva el contenido CDATA tal cual", () => {
  const root = parseXml("<a><![CDATA[x < y && z]]></a>");
  assert.equal(root.text, "x < y && z");
});

test("reporta línea y columna del error de cierre", () => {
  try {
    parseXml("<a>\n  <b>\n  </c>\n</a>");
    assert.fail("debería lanzar error");
  } catch (error) {
    assert.ok(error instanceof XmlSyntaxError);
    assert.equal(error.line, 3);
    assert.match(error.message, /Se esperaba <\/b> pero se encontró <\/c>/);
  }
});

test("detecta elementos sin cerrar", () => {
  assert.throws(() => parseXml("<a><b></b>"), /Elemento <a> sin cerrar/);
});

test("detecta atributos duplicados", () => {
  assert.throws(() => parseXml('<a x="1" x="2"/>'), /duplicado/);
});

test("detecta más de un elemento raíz", () => {
  assert.throws(() => parseXml("<a/><b/>"), /Solo puede haber un elemento raíz/);
});

test("detecta documento vacío y texto fuera de la raíz", () => {
  assert.throws(() => parseXml("   "), /no tiene elemento raíz/);
  assert.throws(() => parseXml("texto<a/>"), /Texto fuera del elemento raíz/);
});

test("detecta etiquetas de cierre sin apertura", () => {
  assert.throws(() => parseXml("<a></a></a>"), /sin apertura|Solo puede/);
});

test("helpers de búsqueda de hijos y descendientes", () => {
  const root = parseXml("<r><x id='1'><y/></x><x id='2'/><z/></r>");
  assert.equal(childrenNamed(root, "x").length, 2);
  assert.equal(firstChild(root, "z").localName, "z");
  assert.equal(firstChild(root, "nope"), null);
  const names = [...descendants(root)].map((e) => e.localName);
  assert.deepEqual(names, ["x", "y", "x", "z"]);
});
