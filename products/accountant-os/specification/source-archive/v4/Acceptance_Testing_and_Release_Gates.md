# NODALTRA Accounting OS — estrategia de pruebas y gates de release

**Escenarios catalogados:** 392 (203 pruebas por tarea, 159 pruebas por control y 30 escenarios transversales).

## 1. Trazabilidad obligatoria

Cada tarea de `task_catalog.csv` tiene `task_id`, `module_id`, entradas, automatización, salida, controles, responsable, modo de automatización, gate humano, interfaz, frecuencia, linaje y `acceptance_test_id`. Cada control de `control_matrix.csv` tiene causa raíz, prevención, detección, corrección, responsable, severidad, módulo, evidencia y `automated_test_id`. Las claves de prueba se resuelven en `tests/acceptance_scenarios.csv`.

## 2. Pirámide de pruebas

- Unitarias: aritmética, reglas, mapeos y normalizadores.
- Contrato: JSON Schema/OpenAPI, compatibilidad de módulos y eventos.
- Integración: PostgreSQL, RLS, APIs externas simuladas, outbox/inbox, almacenamiento documental.
- Workflow: rutas completas, autorizaciones, datos pendientes, escalamiento y excepciones.
- Contables: partida doble, auxiliares, monedas, periodos, cierres y reversas.
- Seguridad: tenant isolation, permisos, SoD, secretos, prompt injection, exportaciones y restore.
- E2E: flujos compra-a-pago, venta-a-cobro, intake-a-posting, nómina, impuestos y cierre.

## 3. Gates de release

1. Todos los tests release-blocking de módulo pasan.
2. No existen referencias de tarea a módulo/control/test ausentes.
3. Todas las tablas con `organization_id` tienen RLS habilitado y forzado.
4. Pruebas con dos tenants no muestran lectura/escritura cruzada.
5. Posting rechaza pólizas descuadradas, periodos cerrados, checklists faltantes, workflow incompleto, decisión profesional obsoleta y actor sin membership.
6. Cada integración externa tiene idempotencia, timeout controlado, retry y DLQ.
7. Un pago de estado desconocido no se marca pagado.
8. Las reglas activas tienen fuente, localizador, fecha de publicación, vigencia, revisión, pruebas y aprobación.
9. Backups restaurados y RTO/RPO aprobados para el entorno.
10. Revisión contable, fiscal, legal, seguridad y DBA firmada.

## 4. Pruebas adversariales mínimas

- CFDI duplicado, cancelado, sustituido, mal formado o de otra entidad.
- Factura con importes extraídos incorrectamente, PDF/ XML divergente o UUID no verificable.
- Proveedor duplicado, RFC inconsistente o cuenta bancaria cambiada.
- Recepción parcial, factura parcial, devolución y nota de crédito.
- Transferencia bancaria duplicada, no identificada, entre cuentas propias o con estatus incierto.
- Dos workers procesan el mismo evento; el efecto financiero ocurre una sola vez.
- Un usuario intenta autoaprobar o publicar en entidad ajena.
- Se modifica la evidencia después de crear un Decision Dossier; la decisión queda stale.
- Regla publicada pero con vigencia futura; no se ejecuta antes de la fecha efectiva.
- Cambio de regla fiscal rompe resultados históricos; se activa la regresión y no se reescribe la historia.
- Error en medio de posting; la transacción completa rollback.
- Restore de backup conserva documentos, hashes, relaciones y audit trail.

## 5. Estado de esta suite

Los escenarios están especificados, no todos ejecutados. La generación estática y la coherencia de referencias se verifican en `VALIDATION_REPORT.md`. La migración PostgreSQL no se ejecutó en este entorno; por tanto no se declara certificación DB/E2E.
