# NODALTRA Decision Workbench — Especificación funcional y de control

**Estado:** contrato de diseño v1.0-draft. **No implementado ni certificado.**

## 1. Propósito

La Decision Workbench es la interfaz profesional desde la que el contador, contralor, responsable fiscal, tesorería, auditor u otro titular de facultades atiende las decisiones que no deben delegarse completamente a una automatización. La meta es que la plataforma resuelva por sí sola operaciones rutinarias y que la persona reciba únicamente decisiones materiales, ambiguas, excepcionales o legalmente reservadas, con información suficiente para decidir.

No es una bandeja genérica de tareas. Es un **expediente de decisión estructurado, versionado, explicable y accionable**.

## 2. Principios no negociables

1. La IA propone y resume; no concede facultades ni sustituye el juicio profesional.
2. Los motores deterministas calculan y validan; el usuario autorizado decide cuando existe un gate humano.
3. Toda decisión se vincula a un snapshot de transacción, evidencias, reglas, perfiles y parámetros.
4. Si cambia el snapshot, la decisión anterior se marca `stale` y no se ejecutan sus efectos.
5. No existe override de un `BLOCK` de seguridad, aislamiento, identidad, póliza descuadrada, periodo cerrado o integridad de evidencia. Los gates revisables solo admiten override si la política lo permite, se registra motivo y se satisfacen aprobaciones adicionales.
6. No se muestra una puntuación única de “confianza” como verdad. Se separan calidad de extracción, completitud, autenticidad de fuente, aplicabilidad de reglas, incertidumbre y riesgo.
7. Las decisiones críticas no pueden ser aprobadas por la misma identidad que solicitó o preparó la operación cuando la matriz SoD lo prohíba.
8. La decisión, sus alternativas, fundamentos, usuario, sello de tiempo, versión de regla y evidencia son auditables.

## 3. Clases de decisión que deben escalarse

| Clase | Automatización permitida | Gate humano |
|---|---|---|
| Clasificación contable rutinaria bajo política aprobada | Propuesta y contabilización automática con pruebas de regla | Solo REVIEW/BLOCK o baja calidad de evidencia |
| Tratamiento contable no rutinario | Preparación de escenarios | Contador responsable / contralor |
| Reconocimiento de ingresos complejo | Análisis de contrato, hechos y evidencia | Contador con facultad de criterio |
| Provisiones y estimaciones materiales | Cálculos y sensibilidad | Aprobación de responsable financiero |
| Deterioro, vida útil o baja material de activos | Preparación de escenarios | Profesional contable autorizado |
| Tratamiento fiscal ambiguo | Reconciliación y escenarios normativos | Responsable fiscal; asesoría legal cuando aplique |
| Declaración fiscal | Preparación, cálculos y expediente | Aprobación y presentación por persona autorizada según el proceso |
| Liberación de pago | Preparación, validación de beneficiario y pago | Doble autorización según riesgo y límites |
| Cambio de política o regla | Draft, diff y pruebas | Revisión de dominio, legal/fiscal y release |
| Cierre de periodo | Checklist automático y conciliaciones | Revisión y aprobación de responsable independiente |
| Hallazgo de auditoría | Analítica y evidencia | Auditor/propietario competente; cierre con verificación independiente |
| Dictamen u opinión profesional reservada | Preparación de expediente | El profesional independiente mantiene la responsabilidad correspondiente |

## 4. Pantallas

### 4.1 Decision Inbox

Filtros: entidad legal, periodo, dominio, prioridad, responsable, fecha límite, estado, módulo y clase de decisión.

Columnas: prioridad, caso, entidad, importe/exposición, periodo afectado, días abierto, motivo del gate, propietario, SLA, estado y dependencias.

Orden por defecto: bloqueos críticos, decisiones que ponen en riesgo vencimiento/cierre, exposición financiera/fiscal, antigüedad y dependencias. La prioridad no se calcula únicamente por importe; considera severidad, vencimiento, materialidad configurada y riesgo.

### 4.2 Decision Dossier

Secciones obligatorias:

- **Pregunta concreta:** qué decisión se solicita y qué no puede decidir el sistema.
- **Resumen ejecutivo:** descripción breve, importe y urgencia.
- **Hechos verificados:** datos, valor, procedencia, fecha, estado de validación y enlace a evidencia.
- **Datos faltantes/desconocidos:** nunca ocultarlos o inferirlos como hechos.
- **Regla aplicable:** identificador, versión, fuente oficial/licenciada/interna, artículo/sección, fecha de publicación, fecha efectiva, alcance y estado de verificación.
- **Pruebas ejecutadas:** checkpoints PASS/WARN/REVIEW/BLOCK, resultados y artefactos.
- **Impacto:** efecto en resultados, balance, impuestos, flujo de efectivo, presupuesto, auxiliares y periodo.
- **Alternativas:** tratamiento A/B/C, condiciones, efectos y riesgos. No se debe presentar una alternativa no soportada como opción válida.
- **Recomendación IA:** claramente etiquetada como sugerencia no vinculante, con fuentes y supuestos.
- **Autoridad necesaria:** rol, límite, segundo aprobador o revisión legal requerida.
- **Historial:** comentarios, solicitudes, decisiones previas, cambios de snapshot y auditoría.

### 4.3 Decision Actions

Acciones: `approve`, `reject`, `request_information`, `return_for_correction`, `defer`, `escalate`, `select_alternative`. Cada acción requiere motivo. Las acciones no disponibles por política se ocultan o se muestran deshabilitadas con explicación.

### 4.4 Approval Panel

Muestra segregación de funciones, autoridad delegada, límites cuantitativos, aprobadores requeridos, conflicto con el solicitante/preparador y secuencia de firmas.

### 4.5 Decision History

Timeline inmutable de creación, visualización, cambios de evidencia, comentarios, revisiones, decisiones, aprobaciones, stale state, ejecución posterior y verificación.

## 5. Estructura del Decision Package

Campos mínimos:

- `decision_case_id`, `organization_id`, `legal_entity_id`, `transaction_id`, `exception_id`, `period_id`.
- `decision_type`, `question`, `summary`, `priority`, `status`, `due_at`, `owner_id`.
- `facts[]`: `fact_key`, `value`, `unit`, `source_ref`, `source_type`, `effective_at`, `validation_status`.
- `evidence_refs[]`: `document_id`, `version_id`, `hash`, `evidence_role`.
- `rule_refs[]`: `rule_key`, `version`, `authority_source_id`, `locator`, `effective_date`, `applicability_result`.
- `checkpoint_refs[]`: `checkpoint_id`, `status`, `severity`, `reason_code`, `test_run_ref`.
- `impact`: financial, tax, cash, budget, reporting period, scenarios.
- `alternatives[]`: option, prerequisites, expected outcomes, limitations, risks.
- `assumptions[]`, `unknowns[]`, `ai_suggestion`, `ai_model_version`, `prompt_version`.
- `required_authority[]`, `approval_chain[]`, `snapshot_hash`, `decision_reason`, `decided_by`, `decided_at`.

## 6. Snapshot y caducidad

El hash del snapshot incluye transacción, evidencias/versión, datos de perfil, reglas, configuración, periodo, autorizaciones y cálculos. Cualquier cambio material invalida el paquete. La persona debe volver a revisar el dossier actualizado.

## 7. Máquina de estados

`draft → awaiting_information → ready_for_review → in_review → decided → execution_pending → executed → post_check_passed → closed`.

Rutas laterales: `escalated`, `rejected`, `deferred`, `stale`, `canceled`. No se puede pasar a `executed` sin que la política de workflow, SoD y checkpoints estén aprobados.

## 8. Indicadores de la interfaz

- Tiempo medio en bandeja por prioridad.
- Porcentaje de paquetes completos al primer envío.
- Decisiones reabiertas por cambio de snapshot.
- Overrides por responsable y motivo.
- Falsas escalaciones y decisiones automáticas revertidas.
- Decisiones vencidas y su impacto.
- Tiempo profesional por decisión, no solo cantidad de clics.

## 9. Criterios de aceptación

- Un caso crítico no aparece “listo” con fuentes o hechos obligatorios ausentes.
- La interfaz enseña valor y procedencia de cada hecho sustantivo.
- Una regla anticipada o no vigente no se presenta como obligatoria.
- Un snapshot cambiado produce `409 STALE_DECISION` al intentar decidir.
- El solicitante no puede autoaprobar cuando SoD lo prohíbe.
- Un BLOCK no se puede sobreescribir por UI, API ni agente.
- La decisión guardada incluye fundamento, autoridad, snapshot y fecha.
- La ejecución posterior pasa por checkpoints de nuevo y queda vinculada a la decisión.
