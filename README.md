# bpmn-dmn-mcp

Servidor [Model Context Protocol (MCP)](https://modelcontextprotocol.io) que permite a un asistente de IA, como Claude, **validar, revisar y evaluar modelos de procesos BPMN 2.0 y tablas de decisión DMN**.

Le das el fichero `.bpmn` o `.dmn` y el asistente puede decirte si el modelo está bien construido, qué reglas incumple, qué caminos puede seguir un expediente, o qué resultado daría una decisión para unos datos concretos.

> **Versión 0.4.0.** Incluye las cinco herramientas planificadas. No tiene dependencias externas: solo necesita Node.js 20 o superior.

---

## Índice

1. [Qué problema resuelve](#qué-problema-resuelve)
2. [Herramientas](#herramientas)
3. [Requisitos](#requisitos)
4. [Levantarlo en tu equipo](#levantarlo-en-tu-equipo)
5. [Conectarlo a Claude](#conectarlo-a-claude)
6. [Cómo usarlo, paso a paso](#cómo-usarlo-paso-a-paso)
7. [Referencia de cada herramienta](#referencia-de-cada-herramienta)
8. [Códigos de regla y de error](#códigos-de-regla-y-de-error)
9. [Estructura del proyecto](#estructura-del-proyecto)
10. [Pruebas](#pruebas)
11. [Desarrollo: añadir una regla o una herramienta](#desarrollo-añadir-una-regla-o-una-herramienta)
12. [Solución de problemas](#solución-de-problemas)
13. [Limitaciones](#limitaciones)
14. [Roadmap](#roadmap)
15. [Contribuir](#contribuir)
16. [Licencia](#licencia)

---

## Qué problema resuelve

Los modelos de procesos y de decisiones contienen la lógica de negocio: qué pasos sigue una solicitud y qué reglas deciden un descuento o una aprobación. Las herramientas habituales solo comprueban que el XML sea correcto. No detectan, por ejemplo:

- un flujo que apunta a una tarea que ya no existe,
- una tabla de decisión donde dos reglas se solapan y ambas coinciden para el mismo caso,
- un camino del proceso que nunca se ejecuta,
- un evento de fin con flechas de salida.

Este servidor cubre esos casos y expone los resultados a un asistente de IA, que puede explicártelos en lenguaje sencillo y proponerte correcciones.

---

## Herramientas

| Herramienta | Para qué sirve | Entrada | Salida |
|---|---|---|---|
| `validate_bpmn` | Comprobar que un proceso BPMN es estructuralmente correcto. | `xml` | Errores, avisos y estadísticas. |
| `lint_bpmn` | Revisar buenas prácticas: nombres, condiciones, alcanzabilidad. | `xml`, `disable` (opcional) | Hallazgos con su regla y resumen. |
| `summarize_process` | Entender un proceso de un vistazo: carriles, decisiones y caminos. | `xml` | Resumen estructurado y en Markdown. |
| `validate_dmn` | Comprobar una tabla de decisión: solapamientos y huecos. | `xml`, `domains` (opcional) | Errores, avisos y análisis por decisión. |
| `evaluate_dmn` | Calcular el resultado de una decisión para unos datos concretos. | `xml`, `inputs`, `decisionId` (opcional) | Reglas que coinciden y resultado. |

---

## Requisitos

- **Node.js 20 o superior.** Comprueba la versión con `node --version`. Descárgalo desde https://nodejs.org si no lo tienes.
- **Claude Desktop** o **Claude Code**, para usarlo desde un asistente.
- No hace falta instalar ninguna dependencia de npm.

---

## Levantarlo en tu equipo

1. **Obtén el código.** Si tienes Git:

   ```bash
   git clone https://github.com/jesusperezpastor-es/bpmn-dmn-mcp.git
   cd bpmn-dmn-mcp
   ```

   Si no, descomprime el zip del proyecto y entra en la carpeta.

2. **Comprueba que funciona.** Ejecuta las pruebas:

   ```bash
   npm test
   ```

   Debes ver `# fail 0` al final. Si algo falla, consulta [Solución de problemas](#solución-de-problemas).

3. **Arranca el servidor a mano (opcional).** Normalmente no hace falta, porque Claude lo lanza por su cuenta. Sirve para comprobar que arranca:

   ```bash
   npm start
   ```

   Verás en la consola `bpmn-dmn-mcp 0.4.0 listo (stdio)`. El servidor espera mensajes por entrada estándar; pulsa `Ctrl+C` para salir.

---

## Conectarlo a Claude

Elige una de las dos opciones. Las dos usan la ruta absoluta a `src/index.js`.

### Opción A: Claude Desktop

1. Abre el fichero de configuración de Claude Desktop:
   - **Windows:** `%APPDATA%\Claude\claude_desktop_config.json` (pega `%APPDATA%\Claude` en la barra de direcciones del Explorador).
   - **macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`.

2. Añade la entrada `bpmn-dmn` dentro de `mcpServers`. Si el fichero ya tiene otros servidores, añádela junto a ellos separándola con una coma:

   ```json
   {
     "mcpServers": {
       "bpmn-dmn": {
         "command": "node",
         "args": ["C:\\ruta\\completa\\bpmn-dmn-mcp\\src\\index.js"]
       }
     }
   }
   ```

   En Windows, las barras invertidas deben escaparse (`\\`). En macOS usa barras normales: `"/ruta/completa/bpmn-dmn-mcp/src/index.js"`.

3. **Reinicia Claude Desktop por completo** (ciérralo desde la bandeja del sistema, no solo la ventana). Al volver a abrirlo, en el chat aparecerá el icono de herramientas con las cinco herramientas de `bpmn-dmn`.

### Opción A bis: instalar el paquete `.mcpb` (sin Node.js)

Si no quieres instalar Node.js ni editar ficheros de configuración, usa el paquete `bpmn-dmn-mcp.mcpb`. Incluye su propio runtime de Node.

1. Descarga `bpmn-dmn-mcp.mcpb`. El paquete se adjunta a cada release del repositorio (todavía no hay ninguna publicada; de momento te lo pasa quien lo haya generado).
2. Abre Claude Desktop y ve a **Configuración → Extensiones → Opciones avanzadas → Instalar extensión…**. También puedes hacer doble clic en el fichero o arrastrarlo a la ventana de Claude.
3. Revisa los permisos y pulsa **Instalar**. Reinicia Claude Desktop si lo pide.

Esta opción solo sirve para Claude Desktop. Si tu organización tiene desactivada la instalación de extensiones, usa la opción A o la B.

Para generar el paquete tú mismo, con la CLI oficial de MCPB (`npm install -g @anthropic-ai/mcpb`), ejecuta `mcpb validate manifest.json` y después `mcpb pack` desde la carpeta del proyecto.

### Opción B: Claude Code

Desde la carpeta del proyecto o desde cualquier sitio, ejecuta:

```bash
claude mcp add bpmn-dmn -- node "C:\ruta\completa\bpmn-dmn-mcp\src\index.js"
```

Comprueba que está registrado con `claude mcp list`.

---

## Cómo usarlo, paso a paso

### 1. Valida un proceso

Adjunta tu fichero `.bpmn` al chat (o pega su contenido) y escribe:

> Valida este proceso BPMN y explícame los errores en lenguaje sencillo.

Claude llamará a `validate_bpmn` con el contenido del fichero. Si quieres que solo compruebe la estructura y no la calidad, este es el paso adecuado.

### 2. Revisa las buenas prácticas

> Revisa este proceso con el linter y dime qué arreglaría primero.

Claude usará `lint_bpmn`. Para ignorar una regla concreta, dile por ejemplo: *«ignora la regla BPM-L001, los nombres de tareas los pondremos después»*.

### 3. Entiende el proceso

> Resume este proceso: quién participa, qué decisiones invoca y por qué caminos puede terminar.

Claude usará `summarize_process`. Útil para documentar un proceso que no es tuyo.

### 4. Valida una tabla de decisión

Adjunta el `.dmn` y escribe:

> Comprueba esta tabla de decisión. Los tipos de cliente posibles son VIP, Estándar y Empresa, y el importe puede ser 500 o 1500.

Claude usará `validate_dmn` pasándole los dominios que indicas. Así puede detectar combinaciones sin regla.

### 5. Prueba una decisión con datos reales

> Con esta tabla de descuentos, ¿qué descuento corresponde a un cliente VIP con un pedido de 1.200 €?

Claude usará `evaluate_dmn` con `inputs: {"Tipo cliente": "VIP", "Importe": 1200}`.

---

## Referencia de cada herramienta

Todas las herramientas devuelven JSON. Los errores de la herramienta (por ejemplo, un argumento que falta) llegan como respuesta con `isError: true`, para que el asistente pueda corregir la llamada.

### `validate_bpmn`

Comprueba la integridad del modelo.

- **Argumentos:** `xml` (texto, obligatorio): contenido completo del `.bpmn`.
- **Resultado:** `valid` (booleano), `errors`, `warnings` y `stats` (`processes`, `flowNodes`, `sequenceFlows`).

Ejemplo de resultado con un error real:

```json
{
  "valid": false,
  "errors": [
    {
      "code": "BPM-V006",
      "severity": "error",
      "elementId": "F2",
      "message": "El flujo \"F2\" referencia \"Fin\" en targetRef, pero ese elemento no existe."
    }
  ],
  "warnings": [],
  "stats": { "processes": 1, "flowNodes": 3, "sequenceFlows": 2 }
}
```

### `lint_bpmn`

Revisa buenas prácticas. Cada hallazgo indica su regla, que puedes desactivar con `disable`.

- **Argumentos:** `xml` (obligatorio), `disable` (lista opcional de identificadores como `"BPM-L001"`).
- **Resultado:** `valid` (false solo si hay errores graves), `findings` (cada uno con `rule`, `severity`, `elementId`, `message`) y `summary` (`errors`, `warnings`, `rulesRun`).

Ejemplo con el fichero `examples/revision-con-fallos.bpmn` (resumido):

```text
BPM-L001 warning T1 - La actividad "T1" no tiene nombre.
BPM-L003 warning G1 - La pasarela "G1" tiene 2 salidas y no tiene nombre.
BPM-L004 warning F3 - El flujo "F3" sale de la pasarela "G1" sin conditionExpression.
BPM-L005 warning T3 - El nodo "T3" no es alcanzable desde ningún evento de inicio.
BPM-L007 error   E1 - El evento de fin "E1" tiene flujos de salida.
BPM-L008 error   S1 - El evento de inicio "S1" tiene flujos de entrada.
BPM-L010 warning F8 - Los flujos "F7" y "F8" conectan los mismos nodos.
```

### `summarize_process`

Describe el proceso sin que tengas que leer el XML.

- **Argumentos:** `xml` (obligatorio).
- **Resultado:** `processes` (por cada proceso: `counts`, `byTag`, `lanes`, `businessRules`, `paths`), `participants` y `markdown`.
- Los caminos se enumeran desde cada evento de inicio hasta un fin. Si hay bucles, aparecen marcados con `↺`. Por defecto se listan hasta 20 caminos y 60 pasos por camino, y se indica si la lista está truncada.

Resumen en Markdown del ejemplo `examples/aprobacion-contratos.bpmn`:

```markdown
**Participantes:** Departamento de compras

## Proceso: Aprobación de solicitud de compra
- Eventos de inicio: 1, de fin: 1
- Actividades: 4, pasarelas: 1
- Carriles: Solicitante, Responsable, Finanzas
- Decisiones DMN invocadas: Descuento
- Caminos encontrados: 2
  - Solicitud recibida → Revisar solicitud → ¿Importe superior a 1.000 €? → Calcular descuento → Registrar pedido → Pedido registrado
  - Solicitud recibida → Revisar solicitud → ¿Importe superior a 1.000 €? → Aprobar con director → Calcular descuento → Registrar pedido → Pedido registrado
```

### `validate_dmn`

Comprueba una tabla de decisión y, si se indican dominios, busca combinaciones sin regla.

- **Argumentos:**
  - `xml` (obligatorio).
  - `domains` (opcional): valores posibles de cada columna de entrada, por su nombre. Ejemplo: `{"Tipo cliente": ["VIP", "Estándar"], "Importe": [500, 1500]}`. Con esto se buscan huecos. Hay un límite de 10.000 combinaciones.
- **Resultado:** `valid`, `errors`, `warnings`, `stats` y `decisions`. Cada decisión incluye su `hitPolicy`, sus `overlaps` (con `certainty`: `definite` o `possible`) y sus `gaps`.

Las políticas de acierto se tratan así:

| Política | ¿Puede haber reglas solapadas? |
|---|---|
| `UNIQUE` | No. Un solapamiento seguro es un error (DMN-V007). |
| `ANY` | Sí, pero deben dar el mismo resultado. Con resultados distintos es un error. |
| `FIRST`, `PRIORITY`, `COLLECT`, `RULE ORDER`, `OUTPUT ORDER` | Sí. Los solapamientos se informan pero no son error. |

Ejemplo de hueco con el fichero `examples/descuentos.dmn` y los dominios `Tipo cliente: ["VIP", "Estándar", "Empresa"]`, `Importe: [500, 1500]`:

```text
Ninguna regla de "Descuento" cubre la combinación {"Tipo cliente":"Empresa","Importe":500}.
Ninguna regla de "Descuento" cubre la combinación {"Tipo cliente":"Empresa","Importe":1500}.
```

Ejemplo de solapamiento con `examples/descuentos-solapado.dmn` (política UNIQUE):

```text
DMN-V007 Las reglas "R1" y "R3" se solapan y la política UNIQUE exige una sola regla por caso.
DMN-V007 Las reglas "R2" y "R3" se solapan y la política UNIQUE exige una sola regla por caso.
```

### `evaluate_dmn`

Aplica la decisión a unos valores concretos.

- **Argumentos:**
  - `xml` (obligatorio).
  - `inputs` (obligatorio): objeto con un valor por columna de entrada, usando el nombre de la columna.
  - `decisionId` (opcional): obligatorio si el documento tiene varias decisiones.
- **Resultado:** `decisionId`, `hitPolicy`, `matchedRules` (reglas que coinciden), `result` y `warnings`.
- Si la política se incumple (por ejemplo, UNIQUE con dos reglas que coinciden), la herramienta devuelve un error explicándolo.

Ejemplo con `examples/descuentos.dmn` y `{"Tipo cliente": "VIP", "Importe": 1200}`:

```json
{
  "decisionId": "Descuento",
  "decisionName": "Descuento",
  "hitPolicy": "UNIQUE",
  "matchedRules": ["R1"],
  "warnings": [],
  "result": { "Descuento": 15 }
}
```

**Tipos de valores.** Los números se pasan como números (`1200`), los textos como texto (`"VIP"`) y los booleanos como `true` o `false`. Una entrada de tipo texto con valor numérico no coincide con un intervalo.

**Expresiones admitidas en las celdas de entrada de la tabla:**

| Celda | Significado |
|---|---|
| `-` o vacía | Cualquier valor. |
| `"VIP"` | Igual a VIP. |
| `< 1000`, `<= 1000`, `> 1000`, `>= 1000`, `= 5` | Comparación numérica. |
| `[1..10]` | Entre 1 y 10, ambos incluidos. |
| `(1..10)` | Entre 1 y 10, sin incluir los extremos. Los mixtos `[1..10)` también valen. |
| `"A", "B", [10..20]` | Cualquiera de la lista. |
| `not("A", "B")` | Cualquier valor salvo los indicados. |

Las expresiones fuera de este subconjunto (fechas, funciones, cálculos) no se evalúan: `validate_dmn` las avisa con DMN-V008.

---

## Códigos de regla y de error

Cada aviso o error tiene un código estable, para poder buscarlo y desactivarlo.

### BPMN: validación (`validate_bpmn`)

| Código | Severidad | Significado |
|---|---|---|
| BPM-V001 | error | XML mal formado. |
| BPM-V002 | error | La raíz no es `definitions`. |
| BPM-V003 | error | No hay ningún `process`. |
| BPM-V004 | error | Identificador repetido. |
| BPM-V005 | error | Un flujo no tiene `sourceRef` o `targetRef`. |
| BPM-V006 | error | Un flujo apunta a un elemento que no existe. |
| BPM-V007 | error | `incoming` u `outgoing` citan un id que no es un flujo. |
| BPM-V008 | error | Una forma del diagrama referencia un elemento que no existe. |
| BPM-V009 | aviso | El proceso no tiene evento de inicio. |
| BPM-V010 | aviso | `incoming` u `outgoing` no coinciden con el flujo real. |

### BPMN: buenas prácticas (`lint_bpmn`)

| Código | Severidad | Regla |
|---|---|---|
| BPM-L000 | error | El XML no se puede leer. |
| BPM-L001 | aviso | Tarea sin nombre. |
| BPM-L002 | aviso | Evento sin nombre. |
| BPM-L003 | aviso | Pasarela con varias salidas sin nombre. |
| BPM-L004 | aviso | Salida de pasarela exclusiva o inclusiva sin condición (salvo la de `default`). |
| BPM-L005 | aviso | Nodo que no se alcanza desde ningún inicio. |
| BPM-L006 | aviso | Nodo sin salidas que no es de fin. |
| BPM-L007 | error | Evento de fin con flujos de salida. |
| BPM-L008 | error | Evento de inicio con flujos de entrada. |
| BPM-L009 | aviso | Proceso sin evento de fin. |
| BPM-L010 | aviso | Dos flujos que conectan los mismos nodos. |
| BPM-L011 | aviso | Proceso sin evento de inicio. |

Para desactivar una regla, pásala en `disable`, por ejemplo `["BPM-L001", "BPM-L002"]`.

### DMN (`validate_dmn` y `evaluate_dmn`)

| Código | Severidad | Significado |
|---|---|---|
| DMN-V001 | error | XML mal formado o raíz incorrecta. |
| DMN-V002 | error | No hay ninguna decisión. |
| DMN-V003 | error | Una decisión no tiene `decisionTable`. |
| DMN-V004 | error | Política de acierto o agregación desconocida. |
| DMN-V005 | error | Una regla tiene distinto número de entradas o salidas que las columnas. |
| DMN-V006 | error | Identificador repetido. |
| DMN-V007 | error | Solapamiento incompatible con la política (UNIQUE, o ANY con resultados distintos). |
| DMN-V008 | aviso | Una entrada no se puede interpretar con el subconjunto soportado. |
| DMN-V009 | aviso | Posible solapamiento que no se puede confirmar. |
| DMN-V010 | aviso | Combinación de valores sin ninguna regla (hueco). |
| DMN-V011 | aviso | No se comprueban huecos: falta el dominio de alguna entrada o hay demasiadas combinaciones. |
| DMN-V012 | aviso | La tabla no tiene reglas. |

---

## Estructura del proyecto

```
bpmn-dmn-mcp/
├── src/
│   ├── index.js       Punto de entrada: lee y escribe JSON-RPC por stdio.
│   ├── mcp.js         Protocolo MCP: initialize, tools/list, tools/call.
│   ├── tools.js       Definición de las cinco herramientas y sus argumentos.
│   ├── xml.js         Parser XML mínimo, sin dependencias.
│   ├── bpmn.js        Índice de modelos BPMN y validación estructural.
│   ├── lint.js        Reglas de buenas prácticas para BPMN (BPM-Lxxx).
│   ├── summarize.js   Resumen de procesos y enumeración de caminos.
│   ├── dmn.js         Tablas de decisión: carga, validación y evaluación.
│   └── feel.js        Subconjunto de FEEL para las celdas de entrada.
├── examples/          Ficheros de ejemplo, correctos y con errores a propósito.
├── test/              Pruebas unitarias e integración (node:test).
├── package.json
├── LICENSE
└── README.md
```

Si quieres entender el código por partes, empieza por `feel.js` y `xml.js`, que son independientes. Después, `bpmn.js` y `dmn.js`. `mcp.js` y `index.js` solo conectan todo con el protocolo.

### Ejemplos incluidos

| Fichero | Qué muestra |
|---|---|
| `examples/aprobacion-contratos.bpmn` | Un proceso correcto con carriles, bifurcación con condiciones e invocación de una decisión. Pasa todas las comprobaciones. |
| `examples/revision-con-fallos.bpmn` | Un proceso estructuralmente válido con errores de buenas prácticas, para probar `lint_bpmn`. |
| `examples/descuentos.dmn` | Una tabla UNIQUE correcta y completa. |
| `examples/descuentos-solapado.dmn` | La misma tabla con reglas solapadas, para ver el error DMN-V007. |

---

## Pruebas

```bash
npm test
```

Se ejecutan más de cien pruebas con el runner integrado de Node.js (`node:test`), sin dependencias. Cubren:

- `xml.test.js`: el parser, sus entidades, sus errores con línea y columna.
- `feel.test.js`: las expresiones de las celdas DMN y las intersecciones entre ellas.
- `bpmn.test.js`: la validación estructural, con un caso por código.
- `lint.test.js`: cada regla del linter, la desactivación de reglas y los ejemplos.
- `summarize.test.js`: conteos, carriles, caminos, bucles y límites.
- `dmn.test.js`: la validación de tablas, políticas, solapamientos y huecos.
- `evaluate.test.js`: la evaluación de cada política de acierto.
- `mcp.test.js`: los mensajes del protocolo y una sesión completa por stdio.

Para ejecutar un solo fichero: `node --test test/lint.test.js`.

---

## Desarrollo: añadir una regla o una herramienta

### Añadir una regla de lint

1. Añade la definición en `LINT_RULES` dentro de `src/lint.js`, con un id nuevo (`BPM-L012`, por ejemplo), su severidad, su título y su descripción.
2. Añade la comprobación en el objeto `checks` con el mismo id. Recibe una función `add(elementId, message)` que registra un hallazgo.
3. Añade una prueba en `test/lint.test.js` que demuestre que la regla se dispara y, si procede, que no se dispara en el ejemplo correcto.
4. Añade la regla a la tabla de la sección [Códigos de regla](#códigos-de-regla-y-de-error) de este README.

### Añadir una herramienta

1. Escribe la lógica en un módulo de `src/` (sin depender de MCP, para poder probarla directamente).
2. Regístrala en `TOOLS` dentro de `src/tools.js`, con su nombre, su descripción (es lo que el asistente lee para decidir cuándo usarla), su JSON Schema y su manejador.
3. Añade pruebas unitarias del módulo y, si cambia el número de herramientas, actualiza la prueba de `tools/list` en `test/mcp.test.js`.
4. Documenta la herramienta en este README.

### Convenciones

- Código y comentarios en español; identificadores en inglés cuando son técnicos.
- Sin dependencias de runtime. Si alguna vez se añade una, justifícalo en el pull request.
- Cada error o aviso lleva un código estable.

---

## Solución de problemas

**Claude no muestra las herramientas de `bpmn-dmn`.**
Revisa que la ruta de `args` existe y apunta a `src/index.js`. Si el fichero de configuración tiene un error de sintaxis JSON, Claude Desktop lo ignora sin avisar: valida el JSON con cualquier validador en línea. Reinicia Claude Desktop cerrándolo completamente.

**`node` no se reconoce como comando.**
Instala Node.js 20 o superior y abre una terminal nueva. En Claude Desktop también puede hacer falta reiniciar la aplicación tras instalar Node.

**`npm test` falla.**
Comprueba la versión de Node con `node --version` (debe ser 20 o superior). Si el fallo es de un fichero concreto, ejecútalo solo con `node --test test/<fichero>.test.js` para ver el detalle.

**El XML no se valida y dice que está mal formado.**
Abre el fichero en un editor que resalte XML. El error indica la línea y la columna. Los errores más habituales son una etiqueta sin cerrar, un atributo sin comillas o un carácter `&` sin escapar (escríbelo como `&amp;`).

**`validate_dmn` avisa de que no se comprueban huecos.**
Es lo esperado si no pasas `domains`. Pásalos, por ejemplo: *«los valores posibles de Tipo cliente son VIP, Estándar y Empresa»*.

**`evaluate_dmn` dice que el documento tiene varias decisiones.**
Indica `decisionId` con el id de la decisión que quieres evaluar. La herramienta te muestra las disponibles.

---

## Limitaciones

- Solo BPMN 2.0 en XML y DMN 1.3 o superior en el subconjunto de tablas de decisión.
- Las comprobaciones de BPMN son estructurales y de buenas prácticas. No simulan la ejecución del proceso ni comprueban datos.
- FEEL soporta solo el subconjunto descrito arriba. Las fechas, funciones y cálculos no se evalúan.
- Con `validate_dmn` los huecos solo se detectan si indicas los dominios de las entradas.
- `evaluate_dmn` con PRIORITY y OUTPUT ORDER usa `outputValues` para ordenar; si una salida no tiene ese atributo, se mantiene el orden de la tabla.
- El servidor no lee ficheros del disco: el contenido del modelo se pasa siempre como texto desde el asistente.
- Se ha probado con Node 22. Debería funcionar en Node 20 o superior, pero esa versión no se ha verificado.

---

## Roadmap

- [x] **v0.1**: `validate_bpmn` y pruebas.
- [x] **v0.2**: `lint_bpmn` con reglas configurables.
- [x] **v0.3**: `validate_dmn` con detección de solapamientos y huecos.
- [x] **v0.4**: `evaluate_dmn`, `summarize_process` y documentación completa.
- [ ] **v1.0**: publicación en el registro de MCP, y comprobación en Claude Desktop y Claude Code en equipos de distintos sistemas.

---

## Contribuir

Las ideas, los issues y los pull requests son bienvenidos. Antes de un cambio grande, abre un issue para hablarlo.

Trabajamos con ramas `feature/*` que se integran en `develop` mediante pull request, y `develop` se pasa a `main` cuando está estable. Cada pull request debe pasar `npm test`.

---

## Licencia

MIT. Ver [LICENSE](LICENSE).
