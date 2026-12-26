# Integración con Blueprint v4 — sin romper el baseline

## 1. Decisión

Mantener v4.0 y Assurance v1.0 como baselines históricos. Este addendum se agrega como capa transversal v4.1 de seguridad e integridad. No renumerar M01–M28 ni declarar dos nuevos módulos de negocio: SEC-PLANE y FIN-ASSURANCE atraviesan a todos los módulos.

## 2. Puntos del baseline que ya son valiosos

- El v4 separa roles `schema_owner`, `migrator`, `api_runtime`, `worker_runtime`, `posting_executor`, `auditor_readonly` y `reporting_readonly`.
- El diseño exige contexto tenant validado desde membership, dentro de transacción.
- La migración 0001 declara RLS/FORCE RLS para muchas tablas y políticas tenant.
- Los contratos de lógica ya incluyen atomicidad, idempotencia, trazabilidad, temporal validity, inmutabilidad y reconciliación.
- Hay contratos de posting, pago, tax, period close, Day Zero y AI autopost.

## 3. Hallazgos que deben cerrarse

1. El reporte v4.0 verifica RLS declarado estáticamente, pero no prueba la semántica de las políticas ni los roles reales en runtime.
2. PostgreSQL table owner/superuser/BYPASSRLS pueden omitir RLS; validar que ningún servicio de aplicación use esos privilegios y que las funciones SECURITY DEFINER no abran un camino lateral.
3. Confirmar RLS/FORCE RLS en todas las tablas y nuevas tablas sensibles, y documentar las tablas globales que legítimamente no llevan tenant.
4. Incluir todas las superficies: caches, R2, reportes, búsqueda/vector store, jobs, exportaciones, backups y soporte.
5. La cifra de 138 tablas RLS es un resultado de análisis estático del paquete v4; debe confirmarse con consultas al catálogo de PostgreSQL una vez instalado.
6. No hay evidencia de ejecución en PostgreSQL real, pentest, restore test ni E2E productivo.
7. La suite de aceptación no demuestra todavía precisión de IA ni precisión contable real: se necesitan golden datasets, holdout y parallel run.
8. SOC/ISO no son entregables del blueprint; son procesos organizacionales y evaluaciones externas posteriores.

## 4. Nuevas entidades de información propuestas

Ver `catalogs/proposed_assurance_schema.csv`. Se recomienda un schema `security` y otro `assurance`, con tenant scoping donde corresponda. No ejecutar DDL nuevo hasta revisión DBA y threat model.

## 5. Integración de eventos

Eventos mínimos:
- `security.access.denied`
- `security.privileged_access.granted`
- `security.data_export.started/completed`
- `security.key.rotated`
- `security.incident.opened/contained/closed`
- `assurance.control.executed/failed`
- `assurance.invariant.violated`
- `assurance.test.run.completed`
- `assurance.release.gate.failed/passed`
- `assurance.claim.expired`

Los eventos deben tener envelope común, versionado, tenant context, actor/service, trace ID y clasificación. Los payloads no deben incluir datos personales o financieros innecesarios.

## 6. Integración con M27 Continuous Update

M27 también monitorea:
- nuevas versiones de ISO/OWASP/NIST/CIS aplicables;
- CVEs, dependencias, runtimes y SDKs;
- nuevos subprocesadores y cambios en términos de IA;
- cambios de contratos API de proveedores;
- vencimiento de certificados, secretos y llaves;
- revisión de riesgos, threat models y documentos de seguridad.

Detectar un update no lo activa. Seguridad, privacidad, tax y lógica crítica requieren revisión y pruebas apropiadas.

## 7. Orden de implementación

1. Ejecutar baseline v4 en PostgreSQL staging y reconciliar catálogo real con static validator.
2. Hacer threat modeling y data inventory por flujo.
3. Añadir pruebas RLS/tenant isolation con runtime roles.
4. Implementar secretos/KMS, control de soporte, audit logging y data classification.
5. Añadir golden datasets y parallel run para operaciones contables.
6. Integrar Decision Workbench y policy engine con step-up approval.
7. Añadir backup/restore, incident response, SOC evidence collection.
8. Pilotear con datos autorizados y scope limitado.
9. General availability sólo tras gates firmados.
