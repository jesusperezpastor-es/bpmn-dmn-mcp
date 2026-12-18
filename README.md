# bpmn-dmn-mcp

**Servidor MCP para validar, revisar y analizar modelos BPMN 2.0 y tablas de decisión DMN** con scoring detallado (0-100) y recomendaciones de mejora.

Adjunta un fichero `.bpmn` o `.dmn` a Claude y obtén:
- ✅ Validación estructural
- 🔍 Revisión de buenas prácticas  
- 📊 Score 0-100 con mejoras exactas
- 📋 Resumen del proceso
- ⚖️ Evaluación de decisiones

> **v0.4.0** • Sin dependencias externas • Solo Node.js 20+

---

## 📋 Tabla de contenidos

1. [¿Qué problema resuelve?](#-qué-problema-resuelve)
2. [Las 7 herramientas](#-las-7-herramientas)
3. [Instalación rápida](#-instalación-rápida)
4. [Cómo usar](#-cómo-usar)
5. [Ejemplos de uso](#-ejemplos-de-uso)
6. [Referencia completa](#-referencia-completa)
7. [Solución de problemas](#-solución-de-problemas)
8. [Requisitos y desarrollo](#-requisitos-y-desarrollo)

---

## 🎯 ¿Qué problema resuelve?

Los modelos de procesos y decisiones contienen la lógica de negocio crítica. Las herramientas normales solo verifican que el XML sea correcto. **Esto NO detecta**:

- ❌ Un flujo que apunta a una tarea que ya no existe
- ❌ Una tabla de decisión donde dos reglas se solapan
- ❌ Un camino del proceso que nunca se ejecuta
- ❌ Un evento de fin con flechas de salida
- ❌ Falta de nombres, documentación o roles asignados
- ❌ Huecos: combinaciones de entrada sin regla de salida

**Este servidor cubre todo eso** y expone los resultados a Claude, que puede:
- Explicarte los problemas en lenguaje sencillo
- Recomendarte correcciones específicas
- Darte un score con pasos para mejorarlo

---

## 📚 Las 7 herramientas

### **Scoring (⭐ NUEVO)**

| Herramienta | Qué hace | Entrada | Resultado |
|---|---|---|---|
| **`score_bpmn`** | Score 0-100 de BPMN | XML del `.bpmn` | Score por categoría (Estructura, Nombres, Lógica, Mejoras) + recomendaciones exactas |
| **`score_dmn`** | Score 0-100 de DMN | XML del `.dmn` + dominios (opcional) | Score por categoría (Estructura, Calidad, Completitud) + análisis de solapamientos y huecos |

### **Validación y análisis**

| Herramienta | Qué hace | Entrada | Resultado |
|---|---|---|---|
| `validate_bpmn` | Verifica estructura BPMN | XML del `.bpmn` | Errores críticos, avisos, estadísticas |
| `lint_bpmn` | Revisa buenas prácticas | XML del `.bpmn` + reglas a ignorar (opcional) | Hallazgos detallados: nombres, condiciones, alcanzabilidad, etc. |
| `summarize_process` | Resume el proceso | XML del `.bpmn` | Participantes, decisiones, caminos posibles, Markdown |
| `validate_dmn` | Verifica tabla de decisión | XML del `.dmn` + dominios (opcional) | Errores, solapamientos, huecos |
| `evaluate_dmn` | Evalúa una decisión | XML del `.dmn` + valores de entrada | Reglas que coinciden, resultado final |

---

## 🚀 Instalación rápida

### **Paso 1: Descarga**

```bash
git clone https://github.com/jesusperezpastor-es/bpmn-dmn-mcp.git
cd bpmn-dmn-mcp
```

### **Paso 2: Setup automático**

**Windows:**
```powershell
.\setup.bat
```

**macOS/Linux:**
```bash
./setup.sh
```

El script:
- ✅ Instala Node.js si falta
- ✅ Registra el servidor MCP en Claude Desktop
- ✅ Hace backup de tu configuración

### **Paso 3: Reinicia Claude**

- **Claude Desktop:** Cierra completamente (bandeja del sistema) y reabre
- **Claude Code:** Recarga la extensión y abre un chat nuevo

¡Las herramientas aparecerán automáticamente! 🎉

---

## 💡 Cómo usar

### **Scoring: Obtén un score 0-100**

Adjunta tu BPMN o DMN y escribe:

```
"Dame un score detallado de este BPMN y explícame cómo mejorarlo a 100"
```

Claude te mostrará:
- 📊 Score final (0-100)
- 📈 Desglose por categoría
- 🎯 Exactamente qué arreglar
- ✅ Pasos prioritarios para llegar a 100

### **Validación: Encuentra errores críticos**

```
"Valida este proceso BPMN y explícame los errores"
```

Te mostrará errores estructurales que impiden ejecución.

### **Linting: Revisa buenas prácticas**

```
"Revisa este proceso con el linter"
```

Te mostrará problemas de nombres, condiciones, alcanzabilidad, etc.

### **Resumen: Entiende el proceso**

```
"Resume este proceso: quién participa, qué decisiones tiene y por qué caminos puede terminar"
```

Útil para documentar procesos que no escribiste.

### **DMN: Valida tablas de decisión**

```
"Comprueba esta tabla DMN. Los valores posibles de cliente son VIP, Estándar, Empresa"
```

Claude detectará automáticamente solapamientos y huecos.

### **DMN: Evalúa una decisión**

```
"Con esta tabla de descuentos, ¿qué descuento da un cliente VIP con 1.200€?"
```

Te mostrará qué reglas coincidieron y el resultado.

---

## 🔧 Ejemplos de uso

### **Ejemplo 1: Validar un proceso con errores**

**Input:**
```
Adjunta: mi-proceso.bpmn
"Valida este proceso"
```

**Output:**
```
Encontré estos errores:

BPM-V006: El flujo "Flow_5" apunta a "Task_99" pero ese elemento no existe.
BPM-V007: El evento "StartEvent_1" declara incoming "Flow_1", pero ese no es un flujo válido.

Estadísticas:
- Procesos: 1
- Nodos de flujo: 8
- Flujos: 7
```

### **Ejemplo 2: Scoring de un BPMN**

**Input:**
```
Adjunta: solicitud-aprobacion.bpmn
"Dame un score de este proceso"
```

**Output:**
```
📊 Score: 72/100

Desglose:
- Estructura (40): 35/40 → Válido pero falta evento de fin
- Nombres (30): 20/30 → 2 tareas sin nombre
- Lógica (20): 12/20 → Flujo sin condición en pasarela
- Mejoras (10): 5/10 → Falta documentación

🎯 Top 3 mejoras para llegar a 100:
1. Añade nombres a Task_1 y Task_3
2. Añade condición al flujo Flow_5
3. Documenta el proceso
```

### **Ejemplo 3: Evaluar una decisión DMN**

**Input:**
```
Adjunta: descuentos.dmn
"¿Qué descuento da un cliente VIP con importe 1500?"
```

**Output:**
```
Decisión: Descuento
Política: UNIQUE
Entrada: {"Tipo cliente": "VIP", "Importe": 1500}

Reglas que coinciden:
- R1: Tipo cliente = "VIP", Importe >= 1000 → Descuento = 15%

Resultado: Descuento = 15%
```

---

## 📖 Referencia completa

### **score_bpmn: Análisis detallado de BPMN**

Calcula un score 0-100 basado en 4 categorías:

**1. Estructura (40%)**
- ✅ XML válido y bien formado
- ✅ Proceso tiene evento de inicio
- ✅ Proceso tiene evento de fin
- ✅ Todos los nodos son alcanzables
- ✅ No hay eventos de fin con salidas
- ✅ No hay eventos de inicio con entradas

**2. Nombres y documentación (30%)**
- ✅ Todas las tareas tienen nombre
- ✅ Todos los eventos tienen nombre
- ✅ Pasarelas con múltiples salidas tienen nombre
- ✅ Todas las salidas condicionales tienen expresión

**3. Lógica (20%)**
- ✅ No hay flujos duplicados
- ✅ Todos los nodos (excepto fin) tienen salida

**4. Mejoras (10%)**
- ✅ Proceso claramente definido
- ✅ Pocos problemas de linting

**Ejemplo de respuesta:**
```json
{
  "score": 85,
  "maxScore": 100,
  "categories": {
    "structure": {
      "score": 35,
      "max": 40,
      "items": [
        { "issue": "✅ Modelo estructuralmente válido", "points": 15, "severity": "ok" },
        { "issue": "❌ 1 nodo no alcanzable (Task_5)", "points": -5, "severity": "high", "fix": "Conecta Task_5 al flujo principal o elimínalo" }
      ]
    }
  },
  "summary": {
    "level": "Bueno",
    "recommendation": "✅ Bueno: Tu modelo está bueno. Implementa 2 de estas mejoras para subirlo a 100."
  }
}
```

### **score_dmn: Análisis detallado de DMN**

Calcula un score 0-100 basado en 3 categorías:

**1. Estructura (40%)**
- ✅ XML válido
- ✅ Tiene reglas
- ✅ Política de decisión válida

**2. Calidad (35%)**
- ✅ Sin solapamientos críticos
- ✅ Política de decisión apropiada
- ✅ Resultados consistentes

**3. Completitud (25%)**
- ✅ Sin huecos (si se indican dominios)
- ✅ Entradas documentadas

**Ejemplo de respuesta:**
```json
{
  "score": 90,
  "maxScore": 100,
  "categories": {
    "structure": { "score": 40, "max": 40 },
    "quality": { "score": 32, "max": 35 },
    "completeness": { "score": 18, "max": 25 }
  },
  "summary": {
    "level": "Excelente",
    "recommendation": "🌟 Excelente: Tu tabla está excelente."
  }
}
```

### **validate_bpmn: Validación estructural**

**Errores (el modelo no es válido):**
| Código | Significado |
|--------|-------------|
| BPM-V001 | XML mal formado |
| BPM-V002 | La raíz no es `definitions` |
| BPM-V003 | No hay ningún `process` |
| BPM-V004 | Identificador repetido |
| BPM-V005 | Un flujo no tiene `sourceRef` o `targetRef` |
| BPM-V006 | Un flujo apunta a elemento que no existe |
| BPM-V007 | `incoming`/`outgoing` citan un id inválido |
| BPM-V008 | Una forma referencia elemento inexistente |
| BPM-V009 | El proceso no tiene evento de inicio |
| BPM-V010 | `incoming`/`outgoing` no coinciden con flujo real |

### **lint_bpmn: Buenas prácticas**

| Código | Severidad | Regla |
|--------|-----------|-------|
| BPM-L001 | warning | Tarea sin nombre |
| BPM-L002 | warning | Evento sin nombre |
| BPM-L003 | warning | Pasarela con varias salidas sin nombre |
| BPM-L004 | warning | Salida de pasarela sin condición |
| BPM-L005 | warning | Nodo no alcanzable desde inicio |
| BPM-L006 | warning | Nodo sin salidas que no es de fin |
| BPM-L007 | error | Evento de fin con flujos de salida |
| BPM-L008 | error | Evento de inicio con flujos de entrada |
| BPM-L009 | warning | Proceso sin evento de fin |
| BPM-L010 | warning | Dos flujos conectan los mismos nodos |
| BPM-L011 | warning | Proceso sin evento de inicio |

**Desactivar reglas:**
```
"Revisa este proceso pero ignora BPM-L001 y BPM-L002"
```

### **validate_dmn: Validación de tablas**

**Errores:**
| Código | Significado |
|--------|-------------|
| DMN-V001 | XML mal formado o raíz incorrecta |
| DMN-V002 | No hay ninguna decisión |
| DMN-V003 | Decisión sin `decisionTable` |
| DMN-V004 | Política o agregación desconocida |
| DMN-V005 | Regla con distinto número de entradas/salidas |
| DMN-V006 | Identificador repetido |
| DMN-V007 | Solapamiento incompatible con política |
| DMN-V008 | Entrada no soportada |
| DMN-V009 | Posible solapamiento (no confirmado) |
| DMN-V010 | Combinación sin regla (hueco) |
| DMN-V011 | No se comprueban huecos (falta dominio) |
| DMN-V012 | Tabla sin reglas |

**Políticas de decisión:**
| Política | ¿Reglas solapadas? |
|----------|-------------------|
| UNIQUE | No → Error si hay solapamiento |
| ANY | Sí, si resultan igual → Error si resultados distintos |
| FIRST / PRIORITY / COLLECT | Sí → Solo avisos |

### **evaluate_dmn: Evaluación con valores**

**Expresiones admitidas en celdas:**

| Expresión | Significado |
|-----------|-------------|
| `-` o vacía | Cualquier valor |
| `"VIP"` | Igual a VIP |
| `< 1000`, `<= 1000`, `> 1000`, `>= 1000` | Comparación numérica |
| `= 5` | Igual a 5 |
| `[1..10]` | Entre 1 y 10 (inclusive) |
| `(1..10)` | Entre 1 y 10 (exclusivo) |
| `[1..10)` | Mixto |
| `"A", "B", [10..20]` | Cualquiera de la lista |
| `not("A", "B")` | Cualquier valor salvo los indicados |

---

## ❓ Solución de problemas

### "Node.js no se reconoce"
Instala Node.js desde https://nodejs.org y abre una terminal nueva.

### "Las herramientas no aparecen"
**Claude Desktop:** Cierra completamente (bandeja del sistema) y reabre.
**Claude Code:** Recarga la extensión en VS Code y abre un chat nuevo.

### "El setup dice que Claude Desktop no está instalado"
Es normal si solo tienes Claude Code. Usa:
```powershell
.\install-claude-code.bat        # Windows
./install-claude-code.sh         # macOS/Linux
```

### Desinstalar
```bash
npm run remove
```

---

## ⚙️ Requisitos y desarrollo

### **Requisitos**
- **Node.js 20 o superior** ([descargar](https://nodejs.org))
- **Claude Desktop** o **Claude Code**
- Sin dependencias de runtime (npm)

### **Estructura del proyecto**

```
bpmn-dmn-mcp/
├── src/
│   ├── index.js       Punto de entrada: JSON-RPC por stdio
│   ├── mcp.js         Protocolo MCP
│   ├── tools.js       Definición de las 7 herramientas
│   ├── xml.js         Parser XML mínimo
│   ├── bpmn.js        Índice BPMN y validación
│   ├── lint.js        Reglas de buenas prácticas (BPM-Lxxx)
│   ├── score.js       Sistema de scoring 0-100
│   ├── summarize.js   Resumen de procesos
│   ├── dmn.js         Validación y evaluación DMN
│   └── feel.js        Subconjunto FEEL
├── test/              Pruebas unitarias (100+ pruebas)
├── examples/          Ficheros BPMN y DMN de ejemplo
├── setup.bat / .sh    Instalación automática
└── package.json
```

### **Comandos**

```bash
npm test              # Ejecutar pruebas
npm start             # Arrancar servidor manualmente
npm run setup         # Registrar en Claude (interactivo)
npm run remove        # Desregistrar de Claude
```

### **Desarrollo: Añadir una regla**

1. Abre `src/lint.js`
2. En `LINT_RULES`, añade entrada con id nuevo (ej: `BPM-L012`)
3. En `checks`, implementa la comprobación
4. Añade prueba en `test/lint.test.js`

### **Convenciones**
- Código y comentarios: **español**
- Identificadores técnicos: **inglés**
- Sin dependencias de runtime
- Cada error/aviso: código estable

### **Limitaciones**
- Solo BPMN 2.0 (XML) y DMN 1.3+ (tablas)
- Validación estructural (no simula ejecución)
- FEEL: solo subconjunto (sin fechas, funciones)
- `validate_dmn`: huecos solo con dominios
- Probado en Node 22; debería funcionar en Node 20+

---

## 🗺️ Roadmap

- [x] v0.1: `validate_bpmn` y pruebas
- [x] v0.2: `lint_bpmn` con reglas configurables
- [x] v0.3: `validate_dmn` con solapamientos y huecos
- [x] v0.4: `evaluate_dmn`, `summarize_process`, scoring
- [ ] v1.0: Publicación en registro de MCP

---

## 🤝 Contribuir

Las ideas, issues y PRs son bienvenidas. Antes de cambios grandes, abre un issue.

**Flujo de contribución:**
1. Ramas `feature/*` → `develop` por PR
2. `develop` → `main` cuando está estable
3. Cada PR debe pasar `npm test`

---

## 📄 Licencia

MIT
