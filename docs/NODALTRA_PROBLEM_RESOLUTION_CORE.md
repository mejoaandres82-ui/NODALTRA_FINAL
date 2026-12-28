# NODALTRA Problem Resolution Core (PRC)

**Documento:** NPRC-001  
**Versión:** 1.0  
**Fecha:** 28 de diciembre de 2026  
**Estado:** implementación inicial en rama aislada; requiere CI y revisión antes de integrarse  
**Ámbito:** productores agrícolas y pecuarios, redes comerciales y operaciones agroalimentarias. No habilita el vertical de restaurantes.

## 1. Propósito

El Problem Resolution Core convierte una problemática expresada por un productor o detectada en una operación en un proceso verificable de comprensión, intervención y evolución.

No es un tracker de incidencias. Un caso debe contener:

1. La experiencia o condición reportada y su contexto.
2. Un modelo causal versionado con variables, relaciones, retrasos y ciclos de retroalimentación.
3. Mediciones con unidad, periodo, procedencia y nivel de confianza.
4. Una o más intervenciones con mecanismo esperado, riesgos y aprobación humana independiente.
5. Tareas asignadas a miembros activos de la organización, con fechas, responsables, bloqueos y evidencia de finalización.
6. Evaluaciones temporales que comparan línea base y observaciones posteriores.
7. Un historial append-only proyectado al observador de procesos existente.

El sistema no puede afirmar que una intervención causó un cambio solamente porque el indicador mejoró después. En la versión 1, toda evaluación conserva `causal_attribution=not_established`.

## 2. Principios de modelado

### 2.1. Los síntomas no son las causas

Cada caso se representa como un modelo causal versionado. El modelo puede contener:

- **Variables:** stocks, flujos, estados y variables auxiliares.
- **Relaciones causales:** origen, destino, polaridad, retraso, explicación, evidencia y confianza.
- **Bucles de retroalimentación:** variables participantes, dinámica, valencia práctica, evidencia y confianza.

La secuencia de investigación puede pasar de manifestación a mecanismo inmediato, restricciones estructurales, reglas/incentivos y antecedentes históricos. No se exige una sola causa raíz: varias causas pueden concurrir o producir el mismo resultado.

### 2.2. Retroalimentación y valoración son dimensiones distintas

No se debe confundir la clasificación dinámica con el beneficio para el productor:

| Dinámica | Qué describe | Valencia |
|---|---|---|
| Reinforcing (R) | Amplifica el cambio inicial | Puede ser beneficiosa, perjudicial o mixta |
| Balancing (B) | Contrarresta una desviación | Puede estabilizar o mantener un equilibrio perjudicial |
| Unknown | No hay evidencia suficiente para clasificar | Desconocida |

Por ello el contrato guarda por separado `dynamics` y `valence`.

### 2.3. Evidencia y confianza

El estado de evidencia de una relación puede ser:

- `direct_testimony`
- `multiple_testimonies`
- `documentary`
- `corroborated`
- `statistical`
- `derived`
- `hypothesis`
- `contradicted`

La confianza es `high`, `medium` o `low`. La confianza no reemplaza la clase de evidencia: varias fuentes que copian una misma declaración no se convierten en testimonios independientes.

### 2.4. Medición sin un índice único de salud

Las variables definen unidad, método y cadencia. El motor compara mediciones solamente cuando las unidades coinciden. Cada indicador se evalúa individualmente; no se comprime la economía, el agua, la continuidad, la posición comercial y la sostenibilidad en una calificación global que pueda ocultar daños.

La dirección esperada de una variable puede ser `higher_is_better`, `lower_is_better`, `contextual` o `unknown`. Una variación contextual no se clasifica artificialmente como buena o mala.

## 3. Ciclo de resolución

```text
Experiencia / señal
  -> evidencia y contexto
  -> modelo causal versionado
  -> línea base de medición
  -> puntos de intervención
  -> propuesta con mecanismo y riesgos
  -> aprobación humana diferente del proponente
  -> tareas y responsables
  -> ejecución y captura de resultados
  -> evaluación de evolución
  -> actualización del modelo y estrategia
```

Una intervención propuesta no equivale a una acción aprobada. Una tarea completada no equivale a un problema resuelto. El caso solo puede pasar a `resolved` cuando existe al menos una evaluación favorable o estable con confianza media/alta y no quedan intervenciones ni tareas activas o bloqueadas. La evaluación sigue dejando explícito que la atribución causal no está establecida.

## 4. Dominio de datos

| Entidad | Responsabilidad | Mutabilidad |
|---|---|---|
| `nodaltra_problem_cases` | Caso, dominio, sujeto, severidad, estado y modelo activo | Estado mutable auditado por eventos |
| `nodaltra_problem_model_versions` | Modelo causal normalizado, versión y SHA-256 | Append-only |
| `nodaltra_problem_case_events` | Cronología del caso | Append-only |
| `nodaltra_problem_observations` | Valor, unidad, fecha, evidencia y confianza | Append-only |
| `nodaltra_problem_interventions` | Propuesta, mecanismo, riesgos, aprobación y estado | Solo transición controlada |
| `nodaltra_problem_intervention_events` | Historial de aprobación y ejecución de intervención | Append-only |
| `nodaltra_problem_intervention_tasks` | Trabajo asignado, responsable, vencimiento y estado | Solo transición controlada |
| `nodaltra_problem_intervention_task_events` | Historial de tarea | Append-only |
| `nodaltra_problem_evolution_assessments` | Comparación de observaciones y señal de resultado | Append-only |

Todas las tablas incluyen `tenant_id` y `location_id`, RLS y FORCE RLS. Los historiales no permiten UPDATE ni DELETE al rol runtime. Los casos e intervenciones no permiten borrar; las intervenciones congelan sus términos originales y la aprobación requiere un actor distinto al proponente.

Las tareas sólo pueden asignarse a miembros activos de la organización. La asignación debe usar la identidad del miembro, no un nombre libre.

## 5. Estados de intervención y tarea

### Intervención

```text
proposed -> approved -> in_progress -> completed
    |          |             |
    +-> blocked <------------+
    |          |
    +-> cancelled <-----------+
```

- Un proponente no puede aprobar su propia intervención.
- Para bloquear se exige motivo.
- Para completar se exige una observación de resultado de la misma variable esperada y posterior al inicio documentado.
- Los términos de la propuesta son inmutables; una estrategia diferente crea una nueva intervención.

### Tarea

```text
pending -> in_progress -> completed
   |           |
   +-> blocked <-+
        |
        +-> pending (reopened)
   |           |
   +-> cancelled
```

- Bloquear requiere una razón.
- Completar requiere una nota de resultado.
- Los cambios de estado se registran como eventos y se proyectan en la cronología del caso.
- Responsable y vencimiento quedan fijados al crear la tarea en v1; reasignar o reprogramar sin un flujo explícito de auditoría está bloqueado. Para cambiar el compromiso se crea una nueva tarea.
- La finalización de una tarea no marca automáticamente como completada la intervención.

## 6. Evaluación de evolución

La comparación requiere dos observaciones de la misma variable, unidad y versión de modelo. La segunda debe ser posterior a la primera.

El motor calcula:

- `delta = current - baseline`
- `percentChange = delta / abs(baseline) * 100`, salvo que la línea base sea cero.
- `improving`, `deteriorating`, `stable` o `changed_unclassified`.

Si hay intervención vinculada, también compara el signo de cambio con el efecto esperado. Esto genera una señal `favorable_signal`, `adverse_signal`, `no_material_change` o `inconclusive`. El resultado no es una prueba causal. Para atribución se necesitarán diseños de evaluación adicionales, control de factores externos, observaciones repetidas y, cuando sea factible, grupos o escenarios comparables.

Las evaluaciones históricas siempre utilizan la versión del modelo que generó las observaciones, no una versión posterior que pudiera cambiar la definición de las variables.

## 7. API v1

Todas las rutas usan la autenticación actual y el scope de organización/sucursal. Lecturas requieren `operations.read`; mutaciones requieren `operations.manage` y verificación de Origin.

| Método | Ruta | Propósito |
|---|---|---|
| GET | `/api/problems/cases` | Lista casos del scope |
| POST | `/api/problems/cases` | Crea un caso |
| GET | `/api/problems/cases/:caseId` | Lee modelo, mediciones, intervenciones, tareas, evaluaciones e historial |
| PUT | `/api/problems/cases/:caseId/model` | Crea una versión causal |
| POST | `/api/problems/cases/:caseId/observations` | Añade una medición |
| POST | `/api/problems/cases/:caseId/interventions` | Propone una intervención |
| POST | `/api/problems/interventions/:id/transitions` | Aprueba, inicia, bloquea, completa o cancela |
| POST | `/api/problems/interventions/:id/tasks` | Crea una tarea asignable |
| POST | `/api/problems/tasks/:id/transitions` | Cambia estado de la tarea |
| POST | `/api/problems/cases/:caseId/evaluations` | Compara línea base y medición actual |
| POST | `/api/problems/cases/:caseId/status` | Cambia el estado del caso |

La API no acepta que el navegador defina actor, tenant, location o permisos en el cuerpo. El actor procede de la sesión autenticada; la organización y sucursal se autorizan en servidor y PostgreSQL.

## 8. Integración con la arquitectura existente

- **Command ledger:** el esquema se instala con migración versionada `040_problem_resolution_core.sql`.
- **Hyperdrive/PostgreSQL:** PostgreSQL sigue siendo autoridad; no se agrega una base de datos ni un servicio nuevo.
- **RLS:** aislamiento por tenant y location, con FORCE RLS.
- **Flow Explorer:** eventos de caso y tareas se proyectan como `sourceSystem=nodaltra-core`, `flowKey=problem_resolution`. El feed actual sigue mostrando etapas confirmadas, no simulaciones.
- **IA:** los agentes podrán ayudar a construir hipótesis y proponer intervenciones, pero no aprobarlas ni ejecutar operaciones sensibles por sí mismos.

## 9. Ejemplo conceptual: comercialización de maíz

Caso: `maize.commercialization`.

Variables posibles:

- Margen por hectárea (MXN/ha), variable de estado.
- Efectivo disponible (MXN), stock.
- Inventario sin vender (toneladas), stock.
- Capacidad de almacenamiento (toneladas), stock.
- Tiempo hasta el pago (días), variable auxiliar.

Relaciones que deben investigarse, no asumirse:

- Menor capacidad de almacenamiento puede elevar la presión de venta inmediata.
- Mayor presión de venta puede reducir opciones de negociación.
- Menor margen puede reducir el efectivo disponible y la reinversión.
- Inventario almacenado puede generar costo financiero y riesgo de deterioro.

Intervenciones candidatas: cotización comparada, coordinación de volúmenes, transporte conjunto, almacenamiento externo, negociación de condiciones de pago o vinculación con servicios financieros. Cada una debe compararse por beneficio neto, riesgo, plazo, calidad, liquidez y distribución de costos.

No debe recomendarse almacenar si el costo financiero, deterioro, humedad o distancia hacen que el resultado neto sea peor.

## 10. Criterios de aceptación

1. Un caso puede conservar varias versiones de su modelo causal.
2. Toda relación causal registra evidencia, confianza, dirección y retraso.
3. Los ciclos R/B se clasifican separadamente de su valencia.
4. Una observación debe corresponder a una variable y unidad declaradas.
5. No se pueden comparar observaciones con unidades o versiones incompatibles.
6. Un usuario no puede aprobar una intervención que propuso.
7. No puede completarse una intervención sin evidencia posterior a su inicio.
8. Tareas asignadas requieren membresía activa; las transiciones quedan en historial.
9. Los eventos del caso y tareas aparecen en el Flow Explorer sin payloads privados.
10. Un cambio favorable posterior no se presenta como atribución causal probada.
11. Todas las tablas son tenant/location scoped mediante RLS y FORCE RLS.
12. El runtime no puede editar ni borrar modelos, observaciones, evaluaciones o eventos históricos.
13. Los endpoints de mutación quedan protegidos por permisos, Origin y rate limiting.
14. No se ejecutan migraciones ni despliegues a staging o producción como parte de la revisión de esta rama.

## 11. Límites de esta versión

Esta primera versión establece el contrato y el ciclo operativo del núcleo. No incluye:

- Inferencia automática de causalidad a partir de datos observacionales.
- Un catálogo validado de soluciones para todas las cadenas y territorios.
- Integraciones de pagos, contratos, seguros o infraestructura.
- Un marketplace autónomo ni ejecución automática de órdenes.
- Atribución de impacto mediante experimentos o evaluación contrafactual.
- Un modelo causal validado con productores de cada subsector.

La expansión a sistemas especializados debe ocurrir después de validar el núcleo con casos reales y evidencia de productores. El modelo inicial de comercialización de maíz es una hipótesis operativa que debe revisarse con productores, liquidaciones, costos, compradores y resultados reales.
