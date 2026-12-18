/**
 * Sistema de puntuación para modelos BPMN y DMN.
 * Calcula un score 0-100 con recomendaciones detalladas de mejora.
 */

import { loadBpmn, validateBpmn } from './bpmn.js';
import { lintBpmn } from './lint.js';
import { validateDmn, loadDecisions } from './dmn.js';
import { parseLiteral } from './feel.js';

/**
 * Calcula el score de un modelo BPMN (0-100)
 * @param {string} xml - Contenido del fichero BPMN
 * @returns {object} - Score y recomendaciones
 */
export function scoreBpmn(xml) {
  const categories = {
    structure: { max: 40, items: [] },
    naming: { max: 30, items: [] },
    logic: { max: 20, items: [] },
    improvements: { max: 10, items: [] },
  };

  let totalScore = 100;

  try {
    const bpmn = loadBpmn(xml);
    const validation = validateBpmn(xml);
    const linting = lintBpmn(xml);

    // === ESTRUCTURA (40 puntos) ===

    // 1. Validez básica
    if (!validation.valid) {
      categories.structure.items.push({
        issue: 'El modelo tiene errores de estructura',
        points: -15,
        fix: `Corrige estos errores: ${validation.errors.map((e) => `${e.code}: ${e.message}`).join('; ')}`,
        severity: 'critical',
      });
    } else {
      categories.structure.items.push({
        issue: '✅ Modelo estructuralmente válido',
        points: 15,
        severity: 'ok',
      });
    }

    // 2. Tiene evento de inicio
    const hasStartEvent = [...bpmn.nodes.values()].some((n) => n.tag === 'startEvent');
    if (hasStartEvent) {
      categories.structure.items.push({
        issue: '✅ Proceso tiene evento de inicio',
        points: 5,
        severity: 'ok',
      });
    } else {
      categories.structure.items.push({
        issue: 'El proceso no tiene evento de inicio',
        points: -5,
        fix: 'Añade un evento de inicio (círculo pequeño sin relleno)',
        severity: 'critical',
      });
    }

    // 3. Tiene evento de fin
    const hasEndEvent = [...bpmn.nodes.values()].some((n) => n.tag === 'endEvent');
    if (hasEndEvent) {
      categories.structure.items.push({
        issue: '✅ Proceso tiene evento de fin',
        points: 5,
        severity: 'ok',
      });
    } else {
      categories.structure.items.push({
        issue: 'El proceso no tiene evento de fin',
        points: -5,
        fix: 'Añade un evento de fin (círculo pequeño lleno de negro)',
        severity: 'critical',
      });
    }

    // 4. Todos los nodos son alcanzables
    const unreachableNodes = linting.findings.filter((f) => f.rule === 'BPM-L005');
    if (unreachableNodes.length === 0) {
      categories.structure.items.push({
        issue: '✅ Todos los nodos son alcanzables',
        points: 5,
        severity: 'ok',
      });
    } else {
      categories.structure.items.push({
        issue: `${unreachableNodes.length} nodo(s) no alcanzable(s)`,
        points: -8,
        fix: `Elimina o conecta estos nodos al flujo principal: ${unreachableNodes.map((f) => f.elementId).join(', ')}`,
        severity: 'high',
      });
    }

    // 5. No hay eventos de fin con salidas
    const endEventsWithOutgoing = linting.findings.filter((f) => f.rule === 'BPM-L007');
    if (endEventsWithOutgoing.length === 0) {
      categories.structure.items.push({
        issue: '✅ Los eventos de fin no tienen salidas',
        points: 5,
        severity: 'ok',
      });
    } else {
      categories.structure.items.push({
        issue: `${endEventsWithOutgoing.length} evento(s) de fin con salidas`,
        points: -10,
        fix: 'Los eventos de fin no pueden tener flujos salientes. Elimina los flujos.',
        severity: 'critical',
      });
    }

    // 6. No hay eventos de inicio con entradas
    const startEventsWithIncoming = linting.findings.filter((f) => f.rule === 'BPM-L008');
    if (startEventsWithIncoming.length === 0) {
      categories.structure.items.push({
        issue: '✅ Los eventos de inicio no tienen entradas',
        points: 5,
        severity: 'ok',
      });
    } else {
      categories.structure.items.push({
        issue: `${startEventsWithIncoming.length} evento(s) de inicio con entradas`,
        points: -10,
        fix: 'Los eventos de inicio no pueden tener flujos entrantes. Elimina los flujos.',
        severity: 'critical',
      });
    }

    // === NOMBRES Y DOCUMENTACIÓN (30 puntos) ===

    // 1. Tareas con nombre
    const tasksWithoutName = linting.findings.filter((f) => f.rule === 'BPM-L001');
    if (tasksWithoutName.length === 0) {
      categories.naming.items.push({
        issue: '✅ Todas las tareas tienen nombre',
        points: 10,
        severity: 'ok',
      });
    } else {
      categories.naming.items.push({
        issue: `${tasksWithoutName.length} tarea(s) sin nombre`,
        points: -10,
        fix: `Añade nombres descriptivos a: ${tasksWithoutName.map((f) => f.elementId).join(', ')}`,
        severity: 'high',
      });
    }

    // 2. Eventos con nombre
    const eventsWithoutName = linting.findings.filter((f) => f.rule === 'BPM-L002');
    if (eventsWithoutName.length === 0) {
      categories.naming.items.push({
        issue: '✅ Todos los eventos tienen nombre',
        points: 8,
        severity: 'ok',
      });
    } else {
      categories.naming.items.push({
        issue: `${eventsWithoutName.length} evento(s) sin nombre`,
        points: -6,
        fix: `Añade nombres a: ${eventsWithoutName.map((f) => f.elementId).join(', ')}`,
        severity: 'medium',
      });
    }

    // 3. Pasarelas con nombre (si tienen múltiples salidas)
    const gatewaysWithoutName = linting.findings.filter((f) => f.rule === 'BPM-L003');
    if (gatewaysWithoutName.length === 0) {
      categories.naming.items.push({
        issue: '✅ Pasarelas con múltiples salidas tienen nombre',
        points: 7,
        severity: 'ok',
      });
    } else {
      categories.naming.items.push({
        issue: `${gatewaysWithoutName.length} pasarela(s) sin nombre`,
        points: -5,
        fix: `Nombra las pasarelas: ${gatewaysWithoutName.map((f) => f.elementId).join(', ')}`,
        severity: 'medium',
      });
    }

    // 4. Condiciones en salidas
    const conditionsWithoutExpression = linting.findings.filter((f) => f.rule === 'BPM-L004');
    if (conditionsWithoutExpression.length === 0) {
      categories.naming.items.push({
        issue: '✅ Todas las salidas condicionales tienen expresión',
        points: 5,
        severity: 'ok',
      });
    } else {
      categories.naming.items.push({
        issue: `${conditionsWithoutExpression.length} flujo(s) sin condición`,
        points: -5,
        fix: `Añade condiciones a los flujos de salida de pasarelas: ${conditionsWithoutExpression.map((f) => f.elementId).join(', ')}`,
        severity: 'high',
      });
    }

    // === LÓGICA (20 puntos) ===

    // 1. No hay duplicación de flujos
    const duplicateFlows = linting.findings.filter((f) => f.rule === 'BPM-L010');
    if (duplicateFlows.length === 0) {
      categories.logic.items.push({
        issue: '✅ Sin flujos duplicados',
        points: 10,
        severity: 'ok',
      });
    } else {
      categories.logic.items.push({
        issue: `${duplicateFlows.length} pares de flujos duplicados`,
        points: -8,
        fix: `Elimina los flujos duplicados: ${duplicateFlows.map((f) => f.elementId).join(', ')}`,
        severity: 'high',
      });
    }

    // 2. Nodos con salida
    const nodesWithoutOutgoing = linting.findings.filter((f) => f.rule === 'BPM-L006');
    if (nodesWithoutOutgoing.length === 0) {
      categories.logic.items.push({
        issue: '✅ Todos los nodos (excepto fin) tienen salida',
        points: 10,
        severity: 'ok',
      });
    } else {
      categories.logic.items.push({
        issue: `${nodesWithoutOutgoing.length} nodo(s) sin salida (que no es de fin)`,
        points: -10,
        fix: `Conecta estos nodos o hazlos de fin: ${nodesWithoutOutgoing.map((f) => f.elementId).join(', ')}`,
        severity: 'high',
      });
    }

    // === MEJORAS (10 puntos) ===

    // 1. Proceso sin fin (warning)
    const processWithoutEnd = linting.findings.filter((f) => f.rule === 'BPM-L009');
    if (processWithoutEnd.length === 0) {
      categories.improvements.items.push({
        issue: '✅ Proceso tiene punto final claro',
        points: 5,
        severity: 'ok',
      });
    } else {
      categories.improvements.items.push({
        issue: 'Mejora: añadir evento de fin',
        points: -3,
        fix: 'Aunque no es crítico, añade un evento de fin para claridad',
        severity: 'low',
      });
    }

    // 2. Número de errores/avisos
    const totalIssues = linting.findings.length;
    if (totalIssues <= 2) {
      categories.improvements.items.push({
        issue: '✅ Pocos problemas de linting',
        points: 5,
        severity: 'ok',
      });
    } else {
      const deduction = Math.min(5, Math.floor(totalIssues / 3));
      categories.improvements.items.push({
        issue: `${totalIssues} problemas de linting encontrados`,
        points: -deduction,
        fix: 'Revisa el linting para mejorar la calidad del modelo',
        severity: 'low',
      });
    }
  } catch (err) {
    return {
      error: true,
      message: `Error al analizar el BPMN: ${err.message}`,
      score: 0,
      categories: {},
    };
  }

  // Calcular puntuación final
  for (const [cat, data] of Object.entries(categories)) {
    let catScore = 0;
    for (const item of data.items) {
      catScore += item.points || 0;
    }
    // Nunca bajar de 0 en una categoría
    categories[cat].score = Math.max(0, catScore);
    totalScore = Math.max(0, totalScore + (catScore - data.max));
  }

  totalScore = Math.max(0, Math.min(100, totalScore));

  return {
    score: Math.round(totalScore),
    maxScore: 100,
    categories,
    summary: generateBpmnSummary(totalScore, categories),
  };
}

/**
 * Calcula el score de una tabla DMN (0-100)
 * @param {string} xml - Contenido del fichero DMN
 * @param {object} domains - Valores posibles de cada entrada (opcional)
 * @returns {object} - Score y recomendaciones
 */
export function scoreDmn(xml, domains = {}) {
  const categories = {
    structure: { max: 40, items: [] },
    quality: { max: 35, items: [] },
    completeness: { max: 25, items: [] },
  };

  let totalScore = 100;

  try {
    const validation = validateDmn(xml, { domains });
    // `validation.decisions` solo trae un resumen (hitPolicy, conteo de reglas, solapamientos).
    // Para inspeccionar entradas/salidas columna a columna necesitamos la estructura completa.
    const decisions = loadDecisions(xml);

    // === ESTRUCTURA (40 puntos) ===

    // 1. Validez básica
    if (!validation.valid) {
      categories.structure.items.push({
        issue: 'La tabla tiene errores de estructura',
        points: -20,
        fix: `Corrige estos errores: ${validation.errors.map((e) => `${e.code}: ${e.message}`).join('; ')}`,
        severity: 'critical',
      });
    } else {
      categories.structure.items.push({
        issue: '✅ Tabla estructuralmente válida',
        points: 20,
        severity: 'ok',
      });
    }

    // 2. Tiene reglas
    if (validation.decisions.length === 0) {
      categories.structure.items.push({
        issue: 'La tabla no tiene decisiones',
        points: -20,
        fix: 'Añade al menos una tabla de decisión',
        severity: 'critical',
      });
    } else {
      const totalRules = decisions.reduce((sum, d) => sum + (d.rules ? d.rules.length : 0), 0);
      if (totalRules === 0) {
        categories.structure.items.push({
          issue: 'No hay reglas en las decisiones',
          points: -20,
          fix: 'Añade reglas a la tabla de decisión',
          severity: 'critical',
        });
      } else {
        categories.structure.items.push({
          issue: `✅ Tabla tiene ${totalRules} regla(s)`,
          points: 20,
          severity: 'ok',
        });
      }
    }

    // === CALIDAD (35 puntos) ===

    // 1. Sin solapamientos críticos
    let criticalOverlaps = 0;
    const overlaps = validation.warnings.filter((w) => w.code === 'DMN-V007' || w.code === 'DMN-V009');
    if (overlaps.length > 0) {
      criticalOverlaps = overlaps.filter((o) => o.code === 'DMN-V007').length;
      categories.quality.items.push({
        issue: `${overlaps.length} solapamiento(s) detectado(s)`,
        points: -15,
        fix: `Revisa las reglas que se solapan: ${overlaps.map((o) => o.message).join('; ')}`,
        severity: criticalOverlaps > 0 ? 'critical' : 'medium',
      });
    } else {
      categories.quality.items.push({
        issue: '✅ Sin solapamientos de reglas',
        points: 15,
        severity: 'ok',
      });
    }

    // 2. Política de decisión apropiada
    const hitPolicies = validation.decisions.map((d) => d.hitPolicy || 'UNIQUE');
    const appropriatePolicies = hitPolicies.every((p) => ['UNIQUE', 'ANY', 'FIRST', 'PRIORITY'].includes(p));
    if (appropriatePolicies) {
      categories.quality.items.push({
        issue: '✅ Políticas de decisión apropiadas',
        points: 10,
        severity: 'ok',
      });
    } else {
      categories.quality.items.push({
        issue: 'Política de decisión inusual',
        points: -5,
        fix: `Las políticas son: ${hitPolicies.join(', ')}. Considera usar UNIQUE, ANY, FIRST o PRIORITY`,
        severity: 'low',
      });
    }

    // 3. Resultados consistentes: para cada columna de salida, todas las reglas
    // deberían devolver valores del mismo tipo (todas número, todas texto, etc.).
    const hasConsistentOutputs = decisions.every((d) => {
      if (!d.rules || d.rules.length === 0 || !d.outputs) return true;
      return d.outputs.every((_, columnIndex) => {
        const typesInColumn = new Set();
        for (const rule of d.rules) {
          const text = rule.outputs ? rule.outputs[columnIndex] : undefined;
          if (text === undefined || text === "" || text === "-") continue;
          const literal = parseLiteral(text);
          if (literal) typesInColumn.add(typeof literal.value);
        }
        return typesInColumn.size <= 1;
      });
    });
    if (hasConsistentOutputs) {
      categories.quality.items.push({
        issue: '✅ Resultados consistentes',
        points: 10,
        severity: 'ok',
      });
    } else {
      categories.quality.items.push({
        issue: 'Resultados de tipos distintos',
        points: -8,
        fix: 'Asegúrate de que todos los resultados sean del mismo tipo (números, textos, etc.)',
        severity: 'high',
      });
    }

    // === COMPLETITUD (25 puntos) ===

    // 1. Sin huecos (si se proporcionan dominios)
    if (Object.keys(domains).length > 0) {
      const gaps = validation.warnings.filter((w) => w.code === 'DMN-V010');
      if (gaps.length === 0) {
        categories.completeness.items.push({
          issue: '✅ Sin huecos (todas las combinaciones cubiertas)',
          points: 15,
          severity: 'ok',
        });
      } else {
        const gapCount = gaps.length;
        const deduction = Math.min(15, gapCount * 2);
        categories.completeness.items.push({
          issue: `${gapCount} combinación(es) sin cobertura (huecos)`,
          points: -deduction,
          fix: `Añade reglas para estas combinaciones: ${gaps.map((g) => g.message).join('; ')}`,
          severity: 'high',
        });
      }
    } else {
      categories.completeness.items.push({
        issue: 'No se pueden verificar huecos (no se proporcionaron dominios)',
        points: 0,
        fix: 'Proporciona los dominios para verificar completitud',
        severity: 'info',
      });
    }

    // 2. Entrada con documentación
    const inputsWithDescription = decisions.every((d) => {
      if (!d.inputs) return true;
      return d.inputs.every((inp) => inp.label || inp.expression);
    });
    if (inputsWithDescription) {
      categories.completeness.items.push({
        issue: '✅ Entradas documentadas',
        points: 10,
        severity: 'ok',
      });
    } else {
      categories.completeness.items.push({
        issue: 'Algunas entradas sin descripción',
        points: -5,
        fix: 'Añade descripción a las columnas de entrada',
        severity: 'low',
      });
    }
  } catch (err) {
    return {
      error: true,
      message: `Error al analizar el DMN: ${err.message}`,
      score: 0,
      categories: {},
    };
  }

  // Calcular puntuación final
  for (const [cat, data] of Object.entries(categories)) {
    let catScore = 0;
    for (const item of data.items) {
      catScore += item.points || 0;
    }
    categories[cat].score = Math.max(0, catScore);
    totalScore = Math.max(0, totalScore + (catScore - data.max));
  }

  totalScore = Math.max(0, Math.min(100, totalScore));

  return {
    score: Math.round(totalScore),
    maxScore: 100,
    categories,
    summary: generateDmnSummary(totalScore, categories),
  };
}

function generateBpmnSummary(score, categories) {
  let level = '';
  let emoji = '';

  if (score >= 90) {
    level = 'Excelente';
    emoji = '🌟';
  } else if (score >= 75) {
    level = 'Bueno';
    emoji = '✅';
  } else if (score >= 60) {
    level = 'Aceptable';
    emoji = '⚠️';
  } else if (score >= 40) {
    level = 'Necesita mejora';
    emoji = '❌';
  } else {
    level = 'Crítico';
    emoji = '🚨';
  }

  const improvements = [];
  for (const cat of Object.values(categories)) {
    for (const item of cat.items) {
      if (item.fix) {
        improvements.push(item.fix);
      }
    }
  }

  return {
    level,
    emoji,
    recommendation: `${emoji} ${level}: Tu modelo está ${level.toLowerCase()}. ${
      improvements.length > 0 ? `Implementa ${Math.min(3, improvements.length)} de estas mejoras para subirlo a 100.` : 'Excelente trabajo.'
    }`,
    topImprovements: improvements.slice(0, 5),
  };
}

function generateDmnSummary(score, categories) {
  let level = '';
  let emoji = '';

  if (score >= 90) {
    level = 'Excelente';
    emoji = '🌟';
  } else if (score >= 75) {
    level = 'Bueno';
    emoji = '✅';
  } else if (score >= 60) {
    level = 'Aceptable';
    emoji = '⚠️';
  } else if (score >= 40) {
    level = 'Necesita mejora';
    emoji = '❌';
  } else {
    level = 'Crítico';
    emoji = '🚨';
  }

  const improvements = [];
  for (const cat of Object.values(categories)) {
    for (const item of cat.items) {
      if (item.fix) {
        improvements.push(item.fix);
      }
    }
  }

  return {
    level,
    emoji,
    recommendation: `${emoji} ${level}: Tu tabla está ${level.toLowerCase()}. ${
      improvements.length > 0 ? `Haz estos cambios para mejorar: ${improvements.slice(0, 3).join('; ')}` : 'Excelente trabajo.'
    }`,
    topImprovements: improvements.slice(0, 5),
  };
}
