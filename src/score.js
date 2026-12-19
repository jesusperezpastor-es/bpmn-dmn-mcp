/**
 * Sistema de puntuación para modelos BPMN y DMN.
 * Calcula un score 0-100 con recomendaciones detalladas de mejora.
 *
 * Criterios comunes:
 *  - Cada criterio aporta un elemento a su categoría con los puntos que consigue
 *    (`points`) sobre su peso (`max`).
 *  - Si falla un elemento de un conjunto, el criterio pierde solo su parte
 *    proporcional: 1 tarea sin nombre de 4 con un peso de 10 consigue 7,5 puntos.
 *  - El total es la suma de las categorías ya acotadas y redondeadas, así que el
 *    desglose siempre cuadra con el score final.
 */

import { loadBpmn, validateBpmn, TASK_TAGS, EVENT_TAGS, GATEWAY_TAGS } from './bpmn.js';
import { lintBpmn } from './lint.js';
import { validateDmn, loadDecisions } from './dmn.js';
import { parseLiteral } from './feel.js';
import { childrenNamed } from './xml.js';

/**
 * Puntos que se pierden en un criterio de peso `weight` cuando fallan `bad` de
 * `total` elementos. Sin elementos que comprobar, no se pierde nada.
 * @returns {number} Valor positivo o cero.
 */
function lossOf(weight, bad, total) {
  if (bad === 0 || total === 0) return 0;
  return Math.round((weight * bad / total) * 10) / 10;
}

/**
 * Añade un criterio a una categoría. Si no falla nada consigue su peso completo;
 * si falla, consigue el peso menos la pérdida (proporcional, o `loss` si se indica)
 * y registra la recomendación.
 */
function criterion(category, weight, spec) {
  const { bad, total, okIssue, badIssue, fix, severity, loss } = spec;
  if (bad === 0) {
    category.items.push({ issue: `✅ ${okIssue}`, points: weight, max: weight, severity: 'ok' });
  } else {
    const lost = loss ?? lossOf(weight, bad, total);
    category.items.push({
      issue: badIssue,
      points: Math.round((weight - lost) * 10) / 10,
      max: weight,
      severity,
      fix,
    });
  }
}

/**
 * Cierra las categorías: cada una queda acotada a [0, max] y redondeada.
 * @returns {number} Suma de las puntuaciones de categoría (sobre la suma de sus máximos).
 */
function closeCategories(categories) {
  let earned = 0;
  for (const category of Object.values(categories)) {
    const raw = category.items.reduce((sum, item) => sum + (item.points || 0), 0);
    category.score = Math.round(Math.min(category.max, Math.max(0, raw)));
    earned += category.score;
  }
  return earned;
}

/**
 * Calcula el score de un modelo BPMN (0-100)
 * @param {string} xml - Contenido del fichero BPMN
 * @returns {object} - Score y recomendaciones
 */
export function scoreBpmn(xml) {
  const categories = {
    structure: { label: 'Estructura', max: 40, items: [] },
    naming: { label: 'Nombres', max: 30, items: [] },
    logic: { label: 'Lógica', max: 20, items: [] },
    improvements: { label: 'Mejoras y documentación', max: 10, items: [] },
  };

  try {
    const bpmn = loadBpmn(xml);
    const validation = validateBpmn(xml);
    const linting = lintBpmn(xml);

    const find = (rule) => linting.findings.filter((f) => f.rule === rule);
    const ids = (list) => list.map((item) => item.id ?? item.elementId).join(', ');
    const nodes = [...bpmn.nodes.values()];
    const flows = [...bpmn.flows.values()];
    const hasDiagram = bpmn.diagramRefs.length > 0;

    const outCount = new Map();
    for (const flow of flows) outCount.set(flow.sourceRef, (outCount.get(flow.sourceRef) ?? 0) + 1);

    // === ESTRUCTURA (40 puntos) ===
    const starts = nodes.filter((n) => n.tag === 'startEvent');
    const ends = nodes.filter((n) => n.tag === 'endEvent');

    criterion(categories.structure, 12, {
      bad: validation.valid ? 0 : 1,
      total: 1,
      okIssue: 'Modelo estructuralmente válido',
      badIssue: 'El modelo tiene errores de estructura',
      fix: validation.valid
        ? undefined
        : `Corrige estos errores: ${validation.errors.map((e) => `${e.code}: ${e.message}`).join('; ')}`,
      severity: 'critical',
    });

    criterion(categories.structure, 4, {
      bad: starts.length > 0 ? 0 : 1,
      total: 1,
      okIssue: 'Proceso tiene evento de inicio',
      badIssue: 'El proceso no tiene evento de inicio',
      fix: 'Añade un evento de inicio (círculo pequeño sin relleno)',
      severity: 'critical',
    });

    criterion(categories.structure, 4, {
      bad: ends.length > 0 ? 0 : 1,
      total: 1,
      okIssue: 'Proceso tiene evento de fin',
      badIssue: 'El proceso no tiene evento de fin',
      fix: 'Añade un evento de fin (círculo pequeño lleno de negro)',
      severity: 'critical',
    });

    const unreachable = find('BPM-L005');
    criterion(categories.structure, 5, {
      bad: unreachable.length,
      total: nodes.length,
      okIssue: 'Todos los nodos son alcanzables',
      badIssue: `${unreachable.length} nodo(s) no alcanzable(s)`,
      fix: `Elimina o conecta estos nodos al flujo principal: ${ids(unreachable)}`,
      severity: 'high',
    });

    const endsWithOutgoing = find('BPM-L007');
    criterion(categories.structure, 5, {
      bad: endsWithOutgoing.length,
      total: ends.length,
      okIssue: 'Los eventos de fin no tienen salidas',
      badIssue: `${endsWithOutgoing.length} evento(s) de fin con salidas`,
      fix: `Los eventos de fin no pueden tener flujos salientes. Elimina los flujos de: ${ids(endsWithOutgoing)}`,
      severity: 'critical',
    });

    const startsWithIncoming = find('BPM-L008');
    criterion(categories.structure, 5, {
      bad: startsWithIncoming.length,
      total: starts.length,
      okIssue: 'Los eventos de inicio no tienen entradas',
      badIssue: `${startsWithIncoming.length} evento(s) de inicio con entradas`,
      fix: `Los eventos de inicio no pueden tener flujos entrantes. Elimina los flujos de: ${ids(startsWithIncoming)}`,
      severity: 'critical',
    });

    // Diagrama: solo se exige si el modelo lo incluye; sin diagrama se descuenta el peso entero.
    const missingEdges = flows.filter((f) => !bpmn.edgeRefs.has(f.id)).map((f) => f.id);
    const missingShapes = nodes.filter((n) => !bpmn.shapeRefs.has(n.id)).map((n) => n.id);
    const missingDi = [...missingEdges, ...missingShapes];
    criterion(categories.structure, 5, {
      bad: hasDiagram ? missingDi.length : 1,
      total: hasDiagram ? flows.length + nodes.length : 1,
      okIssue: 'El diagrama dibuja todos los elementos y conectores',
      badIssue: hasDiagram
        ? `${missingDi.length} elemento(s) sin forma o conector en el diagrama`
        : 'El modelo no incluye diagrama (BPMNDiagram)',
      fix: hasDiagram
        ? `Dibuja la forma o el conector de: ${missingDi.join(', ')}`
        : 'Añade el diagrama (BPMNDiagram) con formas y conectores para que el proceso se vea.',
      severity: 'medium',
    });

    // === NOMBRES (30 puntos) ===
    const tasks = nodes.filter((n) => TASK_TAGS.has(n.tag));
    const events = nodes.filter((n) => EVENT_TAGS.has(n.tag));
    const branching = nodes.filter((n) => GATEWAY_TAGS.has(n.tag) && (outCount.get(n.id) ?? 0) > 1);
    const conditionalIds = new Set(
      nodes
        .filter((n) => (n.tag === 'exclusiveGateway' || n.tag === 'inclusiveGateway') && (outCount.get(n.id) ?? 0) > 1)
        .map((n) => n.id),
    );
    const defaultFlowOf = new Map(nodes.map((n) => [n.id, n.element.attributes.default]));
    const conditionalFlows = flows.filter((f) => conditionalIds.has(f.sourceRef) && f.id !== defaultFlowOf.get(f.sourceRef));

    const unnamedTasks = find('BPM-L001');
    criterion(categories.naming, 10, {
      bad: unnamedTasks.length,
      total: tasks.length,
      okIssue: 'Todas las tareas tienen nombre',
      badIssue: `${unnamedTasks.length} tarea(s) sin nombre`,
      fix: `Añade nombres descriptivos (verbo + objeto) a: ${ids(unnamedTasks)}`,
      severity: 'high',
    });

    const unnamedEvents = find('BPM-L002');
    criterion(categories.naming, 8, {
      bad: unnamedEvents.length,
      total: events.length,
      okIssue: 'Todos los eventos tienen nombre',
      badIssue: `${unnamedEvents.length} evento(s) sin nombre`,
      fix: `Añade nombres a los eventos: ${ids(unnamedEvents)}`,
      severity: 'medium',
    });

    const unnamedGateways = find('BPM-L003');
    criterion(categories.naming, 7, {
      bad: unnamedGateways.length,
      total: branching.length,
      okIssue: 'Pasarelas con múltiples salidas tienen nombre',
      badIssue: `${unnamedGateways.length} pasarela(s) sin nombre`,
      fix: `Nombra las pasarelas con la pregunta que decide el camino: ${ids(unnamedGateways)}`,
      severity: 'medium',
    });

    const unconditional = find('BPM-L004');
    criterion(categories.naming, 5, {
      bad: unconditional.length,
      total: conditionalFlows.length,
      okIssue: 'Todas las salidas condicionales tienen expresión',
      badIssue: `${unconditional.length} flujo(s) sin condición en una bifurcación`,
      fix: `Añade condición a cada salida de la pasarela, o marca una como salida por defecto (atributo default): ${ids(unconditional)}`,
      severity: 'high',
    });

    // === LÓGICA (20 puntos) ===
    const duplicates = find('BPM-L010');
    criterion(categories.logic, 10, {
      bad: duplicates.length,
      total: flows.length,
      okIssue: 'Sin flujos duplicados',
      badIssue: `${duplicates.length} flujo(s) duplicado(s)`,
      fix: `Elimina los flujos duplicados: ${ids(duplicates)}`,
      severity: 'high',
    });

    const deadEnds = find('BPM-L006');
    criterion(categories.logic, 10, {
      bad: deadEnds.length,
      total: nodes.filter((n) => n.tag !== 'endEvent').length,
      okIssue: 'Todos los nodos (excepto fin) tienen salida',
      badIssue: `${deadEnds.length} nodo(s) sin salida (que no es de fin)`,
      fix: `Conecta estos nodos o hazlos de fin: ${ids(deadEnds)}`,
      severity: 'high',
    });

    // === MEJORAS Y DOCUMENTACIÓN (10 puntos) ===
    const processesWithoutEnd = find('BPM-L009');
    criterion(categories.improvements, 4, {
      bad: processesWithoutEnd.length,
      total: bpmn.processes.length,
      okIssue: 'Proceso tiene punto final claro',
      badIssue: 'Proceso sin evento de fin',
      fix: 'Añade un evento de fin para dejar claro cómo termina el proceso',
      severity: 'low',
    });

    const undocumented = bpmn.processes.filter(
      (p) => !childrenNamed(p.element, 'documentation').some((d) => d.text.trim() !== ''),
    );
    criterion(categories.improvements, 3, {
      bad: undocumented.length,
      total: bpmn.processes.length,
      okIssue: 'El proceso está documentado',
      badIssue: 'El proceso no tiene documentación (bpmn:documentation)',
      fix: 'Añade bpmn:documentation al proceso con su objetivo, alcance y responsable',
      severity: 'low',
    });

    const totalIssues = linting.findings.length;
    const lintLoss = totalIssues <= 2 ? 0 : Math.min(3, Math.floor(totalIssues / 3));
    const rules = [...new Set(linting.findings.map((f) => f.rule))].join(', ');
    criterion(categories.improvements, 3, {
      bad: lintLoss > 0 ? 1 : 0,
      total: 1,
      loss: lintLoss,
      okIssue: 'Pocos problemas de linting',
      badIssue: `${totalIssues} avisos de lint_bpmn`,
      fix: `Revisa los avisos de lint_bpmn (${rules})`,
      severity: 'low',
    });
  } catch (err) {
    return {
      error: true,
      message: `Error al analizar el BPMN: ${err.message}`,
      score: 0,
      categories: {},
    };
  }

  const total = closeCategories(categories);
  return {
    score: total,
    maxScore: 100,
    categories,
    summary: generateSummary(total, categories),
  };
}

/**
 * Calcula el score de una tabla DMN (0-100)
 * Sin `domains` no se pueden comprobar huecos: esa parte (15 puntos) se excluye
 * y el score se escala a 100 sobre los 85 puntos verificables, indicándolo en `note`.
 * @param {string} xml - Contenido del fichero DMN
 * @param {object} domains - Valores posibles de cada entrada (opcional)
 * @returns {object} - Score y recomendaciones
 */
export function scoreDmn(xml, domains = {}) {
  const hasDomains = Object.keys(domains).length > 0;
  const categories = {
    structure: { label: 'Estructura', max: 40, items: [] },
    quality: { label: 'Calidad', max: 35, items: [] },
    completeness: { label: 'Completitud', max: hasDomains ? 25 : 10, items: [] },
  };

  try {
    const validation = validateDmn(xml, { domains });
    // `validation.decisions` solo trae un resumen (hitPolicy, conteo de reglas, solapamientos).
    // Para inspeccionar entradas/salidas columna a columna necesitamos la estructura completa.
    const decisions = loadDecisions(xml);

    // === ESTRUCTURA (40 puntos) ===
    criterion(categories.structure, 20, {
      bad: validation.valid ? 0 : 1,
      total: 1,
      okIssue: 'Tabla estructuralmente válida',
      badIssue: 'La tabla tiene errores de estructura',
      fix: validation.valid
        ? undefined
        : `Corrige estos errores: ${validation.errors.map((e) => `${e.code}: ${e.message}`).join('; ')}`,
      severity: 'critical',
    });

    const totalRules = decisions.reduce((sum, d) => sum + (d.rules ? d.rules.length : 0), 0);
    const noDecisions = validation.decisions.length === 0;
    const noRules = !noDecisions && totalRules === 0;
    criterion(categories.structure, 20, {
      bad: noDecisions || noRules ? 1 : 0,
      total: 1,
      okIssue: `Tabla tiene ${totalRules} regla(s)`,
      badIssue: noDecisions ? 'La tabla no tiene decisiones' : 'No hay reglas en las decisiones',
      fix: noDecisions ? 'Añade al menos una tabla de decisión' : 'Añade reglas a la tabla de decisión',
      severity: 'critical',
    });

    // === CALIDAD (35 puntos) ===
    const overlaps = validation.warnings.filter((w) => w.code === 'DMN-V007' || w.code === 'DMN-V009');
    const criticalOverlaps = overlaps.filter((o) => o.code === 'DMN-V007').length;
    criterion(categories.quality, 15, {
      bad: overlaps.length > 0 ? 1 : 0,
      total: 1,
      okIssue: 'Sin solapamientos de reglas',
      badIssue: `${overlaps.length} solapamiento(s) detectado(s)`,
      fix: `Revisa las reglas que se solapan: ${overlaps.map((o) => o.message).join('; ')}`,
      severity: criticalOverlaps > 0 ? 'critical' : 'medium',
    });

    const hitPolicies = validation.decisions.map((d) => d.hitPolicy || 'UNIQUE');
    const appropriatePolicies = hitPolicies.every((p) => ['UNIQUE', 'ANY', 'FIRST', 'PRIORITY'].includes(p));
    criterion(categories.quality, 10, {
      bad: appropriatePolicies ? 0 : 1,
      total: 1,
      loss: 5,
      okIssue: 'Políticas de decisión apropiadas',
      badIssue: 'Política de decisión inusual',
      fix: `Las políticas son: ${hitPolicies.join(', ')}. Considera usar UNIQUE, ANY, FIRST o PRIORITY`,
      severity: 'low',
    });

    // Resultados consistentes: para cada columna de salida, todas las reglas
    // deberían devolver valores del mismo tipo (todas número, todas texto, etc.).
    const hasConsistentOutputs = decisions.every((d) => {
      if (!d.rules || d.rules.length === 0 || !d.outputs) return true;
      return d.outputs.every((_, columnIndex) => {
        const typesInColumn = new Set();
        for (const rule of d.rules) {
          const text = rule.outputs ? rule.outputs[columnIndex] : undefined;
          if (text === undefined || text === '' || text === '-') continue;
          const literal = parseLiteral(text);
          if (literal) typesInColumn.add(typeof literal.value);
        }
        return typesInColumn.size <= 1;
      });
    });
    criterion(categories.quality, 10, {
      bad: hasConsistentOutputs ? 0 : 1,
      total: 1,
      loss: 8,
      okIssue: 'Resultados consistentes',
      badIssue: 'Resultados de tipos distintos',
      fix: 'Asegúrate de que todos los resultados sean del mismo tipo (números, textos, etc.)',
      severity: 'high',
    });

    // === COMPLETITUD (25 puntos con dominios, 10 sin ellos) ===
    if (hasDomains) {
      const gaps = validation.warnings.filter((w) => w.code === 'DMN-V010');
      criterion(categories.completeness, 15, {
        bad: gaps.length > 0 ? 1 : 0,
        total: 1,
        loss: Math.min(15, gaps.length * 2),
        okIssue: 'Sin huecos (todas las combinaciones cubiertas)',
        badIssue: `${gaps.length} combinación(es) sin cobertura (huecos)`,
        fix: `Añade reglas para estas combinaciones: ${gaps.map((g) => g.message).join('; ')}`,
        severity: 'high',
      });
    } else {
      // Informativo: no suma ni resta, y la escala a 100 se explica en `note`.
      categories.completeness.items.push({
        issue: 'No se pueden verificar huecos (no se proporcionaron dominios)',
        points: 0,
        max: 0,
        fix: 'Proporciona los dominios (domains) para verificar huecos: vale 15 puntos',
        severity: 'info',
      });
    }

    // Entradas documentadas: cada columna de entrada debe tener su etiqueta (label).
    const inputs = decisions.flatMap((d) => d.inputs ?? []);
    const unlabeled = inputs.filter((inp) => !inp.label);
    criterion(categories.completeness, 10, {
      bad: unlabeled.length,
      total: inputs.length,
      okIssue: 'Todas las entradas tienen etiqueta (label)',
      badIssue: `${unlabeled.length} entrada(s) sin etiqueta`,
      fix: `Añade un label a las columnas de entrada: ${unlabeled.map((inp) => inp.expression || inp.name).join(', ')}`,
      severity: 'low',
    });
  } catch (err) {
    return {
      error: true,
      message: `Error al analizar el DMN: ${err.message}`,
      score: 0,
      categories: {},
    };
  }

  const earned = closeCategories(categories);
  const applicableMax = Object.values(categories).reduce((sum, c) => sum + c.max, 0);
  const score = Math.round((earned * 100) / applicableMax);

  return {
    score,
    maxScore: 100,
    categories,
    ...(hasDomains
      ? {}
      : {
          note: `Sin dominios no se verifican los huecos (15 puntos). El score se calcula sobre ${applicableMax} puntos verificables y se escala a 100.`,
        }),
    summary: generateSummary(score, categories),
  };
}

/** Nivel textual según la puntuación. */
function levelOf(score) {
  if (score >= 90) return { level: 'Excelente', emoji: '🌟' };
  if (score >= 75) return { level: 'Bueno', emoji: '✅' };
  if (score >= 60) return { level: 'Aceptable', emoji: '⚠️' };
  if (score >= 40) return { level: 'Necesita mejora', emoji: '❌' };
  return { level: 'Crítico', emoji: '🚨' };
}

/** Recomendaciones ordenadas de mayor a menor pérdida de puntos. */
function collectImprovements(categories) {
  return Object.values(categories)
    .flatMap((c) => c.items.filter((i) => i.fix).map((i) => ({ fix: i.fix, lost: (i.max ?? 0) - (i.points ?? 0) })))
    .sort((a, b) => b.lost - a.lost)
    .map((i) => i.fix);
}

function generateSummary(score, categories) {
  const { level, emoji } = levelOf(score);
  const improvements = collectImprovements(categories);
  const next =
    improvements.length > 0
      ? `Implementa ${Math.min(3, improvements.length)} de estas mejoras para subir la puntuación.`
      : 'Excelente trabajo.';
  return {
    level,
    emoji,
    recommendation: `${emoji} ${level}. Puntuación: ${score}/100. ${next}`,
    topImprovements: improvements.slice(0, 5),
  };
}
