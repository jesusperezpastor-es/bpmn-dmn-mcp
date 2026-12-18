/**
 * Parser XML mínimo y sin dependencias externas.
 *
 * Cubre lo que necesitan los modelos BPMN y DMN:
 *  - elementos anidados y atributos con comillas simples o dobles,
 *  - elementos vacíos (<a/>), declaración <?xml?>, comentarios, CDATA y DOCTYPE,
 *  - entidades predefinidas (&amp; &lt; &gt; &quot; &apos;) y numéricas (&#60; &#x3C;).
 *
 * No valida contra DTD ni contra esquemas XSD. Su objetivo es producir un árbol
 * fiable y reportar errores de sintaxis con línea y columna.
 *
 * @module xml
 */

/** Error de sintaxis XML con la posición donde se detectó. */
export class XmlSyntaxError extends Error {
  /**
   * @param {string} message Descripción del problema.
   * @param {number} line Línea (empieza en 1).
   * @param {number} column Columna (empieza en 1).
   */
  constructor(message, line, column) {
    super(`${message} (línea ${line}, columna ${column})`);
    this.name = "XmlSyntaxError";
    this.line = line;
    this.column = column;
  }
}

/**
 * Elemento del árbol XML.
 * @typedef {Object} XmlElement
 * @property {string} name Nombre completo con prefijo, p. ej. "bpmn:task".
 * @property {string} localName Nombre sin prefijo, p. ej. "task".
 * @property {Record<string,string>} attributes Atributos tal y como aparecen (ya decodificados).
 * @property {XmlElement[]} children Hijos elemento, en orden de aparición.
 * @property {string} text Texto directo del elemento, sin espacios sobrantes en los extremos.
 */

// Nombre de etiqueta o atributo. Los regex con flag "y" empiezan en lastIndex.
const NAME_RE = /[A-Za-z_:][A-Za-z0-9_.:-]*/y;
const ATTR_RE = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;

const PREDEFINED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/**
 * Sustituye las entidades XML de un texto por su carácter.
 * Las entidades desconocidas se dejan tal cual.
 * @param {string} raw Texto con posibles entidades.
 * @returns {string} Texto decodificado.
 */
export function decodeEntities(raw) {
  return raw.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (match, body) => {
    if (body[0] === "#") {
      const code = body[1] === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      // String.fromCodePoint lanza si el código no es válido; en ese caso dejamos la entidad.
      return code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return PREDEFINED_ENTITIES[body] ?? match;
  });
}

/**
 * Calcula línea y columna (base 1) de una posición dentro del texto.
 * @param {string} text Documento completo.
 * @param {number} at Índice dentro de `text`.
 * @returns {{line:number, column:number}}
 */
function locate(text, at) {
  let line = 1;
  let lastBreak = -1;
  for (let i = 0; i < at && i < text.length; i++) {
    if (text[i] === "\n") {
      line++;
      lastBreak = i;
    }
  }
  return { line, column: at - lastBreak };
}

/** Devuelve el nombre sin prefijo de espacio de nombres. */
function localNameOf(name) {
  const index = name.indexOf(":");
  return index >= 0 ? name.slice(index + 1) : name;
}

/** Salta espacios en blanco a partir de una posición. */
function skipWhitespace(text, pos) {
  while (pos < text.length && /\s/.test(text[pos])) pos++;
  return pos;
}

/**
 * Salta una declaración <!...> (DOCTYPE, p. ej.) respetando el subconjunto interno entre corchetes.
 * @returns {number} Posición posterior a la declaración.
 */
function skipDeclaration(text, pos, fail) {
  let depth = 0;
  for (let i = pos; i < text.length; i++) {
    const c = text[i];
    if (c === "[") depth++;
    else if (c === "]") depth--;
    else if (c === ">" && depth <= 0) return i + 1;
  }
  return fail("Declaración <! sin cerrar", pos);
}

/**
 * Parsea un documento XML y devuelve su elemento raíz.
 *
 * @param {string} source Contenido XML completo.
 * @returns {XmlElement} Elemento raíz.
 * @throws {XmlSyntaxError} Si el documento está mal formado.
 *
 * @example
 * const root = parseXml('<a id="1"><b>hola</b></a>');
 * root.children[0].text; // "hola"
 */
export function parseXml(source) {
  const text = String(source ?? "");
  let pos = 0;
  /** @type {XmlElement[]} Pila de elementos abiertos. */
  const stack = [];
  /** @type {XmlElement|null} */
  let root = null;

  const fail = (message, at = pos) => {
    const { line, column } = locate(text, at);
    throw new XmlSyntaxError(message, line, column);
  };

  while (pos < text.length) {
    // Texto entre etiquetas: solo se admite dentro del elemento raíz.
    if (text[pos] !== "<") {
      const next = text.indexOf("<", pos);
      const end = next === -1 ? text.length : next;
      const chunk = text.slice(pos, end);
      if (stack.length === 0) {
        if (chunk.trim() !== "") fail("Texto fuera del elemento raíz", pos);
      } else {
        stack[stack.length - 1].text += decodeEntities(chunk);
      }
      pos = end;
      continue;
    }

    // Declaración <?xml ...?> y otras instrucciones de procesamiento: se ignoran.
    if (text.startsWith("<?", pos)) {
      const end = text.indexOf("?>", pos);
      if (end === -1) fail("Instrucción de procesamiento sin cerrar", pos);
      pos = end + 2;
      continue;
    }

    // Comentarios: se ignoran.
    if (text.startsWith("<!--", pos)) {
      const end = text.indexOf("-->", pos + 4);
      if (end === -1) fail("Comentario sin cerrar", pos);
      pos = end + 3;
      continue;
    }

    // CDATA: su contenido se añade tal cual al texto del elemento actual.
    if (text.startsWith("<![CDATA[", pos)) {
      const end = text.indexOf("]]>", pos + 9);
      if (end === -1) fail("Sección CDATA sin cerrar", pos);
      if (stack.length === 0) fail("CDATA fuera del elemento raíz", pos);
      stack[stack.length - 1].text += text.slice(pos + 9, end);
      pos = end + 3;
      continue;
    }

    // DOCTYPE u otras declaraciones: se saltan.
    if (text.startsWith("<!", pos)) {
      pos = skipDeclaration(text, pos, fail);
      continue;
    }

    // Etiqueta de cierre: debe coincidir con el elemento abierto más reciente.
    if (text.startsWith("</", pos)) {
      const closeStart = pos;
      pos += 2;
      NAME_RE.lastIndex = pos;
      const match = NAME_RE.exec(text);
      if (!match) fail("Etiqueta de cierre sin nombre válido", closeStart);
      const name = match[0];
      pos = skipWhitespace(text, NAME_RE.lastIndex);
      if (text[pos] !== ">") fail(`Se esperaba '>' al cerrar </${name}>`, pos);
      pos++;
      if (stack.length === 0) fail(`Etiqueta de cierre </${name}> sin apertura`, closeStart);
      const open = stack[stack.length - 1];
      if (open.name !== name) {
        fail(`Se esperaba </${open.name}> pero se encontró </${name}>`, closeStart);
      }
      open.text = open.text.trim();
      stack.pop();
      continue;
    }

    // Etiqueta de apertura, con sus atributos.
    const tagStart = pos;
    pos++;
    NAME_RE.lastIndex = pos;
    const nameMatch = NAME_RE.exec(text);
    if (!nameMatch) fail("Nombre de elemento no válido", tagStart);
    const name = nameMatch[0];
    pos = NAME_RE.lastIndex;

    /** @type {Record<string,string>} */
    const attributes = {};
    let selfClosing = false;
    for (;;) {
      pos = skipWhitespace(text, pos);
      if (pos >= text.length) fail(`Etiqueta <${name}> sin cerrar`, tagStart);
      if (text.startsWith("/>", pos)) {
        selfClosing = true;
        pos += 2;
        break;
      }
      if (text[pos] === ">") {
        pos++;
        break;
      }
      ATTR_RE.lastIndex = pos;
      const attrMatch = ATTR_RE.exec(text);
      if (!attrMatch) fail(`Atributo no válido en <${name}>`, pos);
      const attrName = attrMatch[1];
      if (Object.prototype.hasOwnProperty.call(attributes, attrName)) {
        fail(`Atributo "${attrName}" duplicado en <${name}>`, pos);
      }
      attributes[attrName] = decodeEntities(attrMatch[2] ?? attrMatch[3] ?? "");
      pos = ATTR_RE.lastIndex;
    }

    /** @type {XmlElement} */
    const element = { name, localName: localNameOf(name), attributes, children: [], text: "" };
    if (stack.length === 0) {
      if (root !== null) fail("Solo puede haber un elemento raíz", tagStart);
      root = element;
    } else {
      stack[stack.length - 1].children.push(element);
    }
    // Un elemento autocerrado (<a/>) no se apila: no puede tener hijos ni texto.
    if (!selfClosing) stack.push(element);
  }

  if (stack.length > 0) {
    fail(`Elemento <${stack[stack.length - 1].name}> sin cerrar`, text.length);
  }
  if (root === null) fail("El documento no tiene elemento raíz", text.length);
  return root;
}

/**
 * Hijos directos de un elemento con un nombre local concreto.
 * @param {XmlElement} element
 * @param {string} localName
 * @returns {XmlElement[]}
 */
export function childrenNamed(element, localName) {
  return element.children.filter((child) => child.localName === localName);
}

/**
 * Primer hijo directo con un nombre local concreto, o null.
 * @param {XmlElement} element
 * @param {string} localName
 * @returns {XmlElement|null}
 */
export function firstChild(element, localName) {
  return element.children.find((child) => child.localName === localName) ?? null;
}

/**
 * Recorre todos los descendientes en profundidad (no incluye el propio elemento).
 * @param {XmlElement} element
 * @returns {Generator<XmlElement>}
 */
export function* descendants(element) {
  for (const child of element.children) {
    yield child;
    yield* descendants(child);
  }
}
