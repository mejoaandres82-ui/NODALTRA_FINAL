# Release Gates & Assurance Evidence

## 1. Niveles de aseguramiento

- A1 Design: requisitos, amenazas, contratos, datos y reglas aprobados.
- A2 Build: código, schemas, migraciones, pruebas y SBOM conformes.
- A3 System: integración, seguridad, concurrencia, reconciliación y E2E superados.
- A4 Operational: monitoreo, incidentes, restore, permisos y controles funcionando.
- A5 Independent: revisión externa de seguridad y control; attestation cuando se busque.

No usar un solo PASS estático como aprobación de producción.

## 2. Release gates bloqueantes

### G0 — Requisitos y contratos
- 100% de módulos, API, eventos, datos, reglas, tareas y controles tienen owner y versión.
- Conteos/documentación salen de un manifiesto canónico generado, no editado a mano.
- Todos los contratos usan schemas estrictos y enums cerrados.
- No hay rutas, eventos, tablas ni campos huérfanos.

### G1 — Seguridad y privacidad
- Threat model actualizado y revisado.
- 100% de tablas tenant-scoped con RLS/FORCE RLS o excepción documentada y aprobada.
- Tests cruzados con roles de runtime y rutas API; cero lectura/escritura cross-tenant.
- MFA 100% de privilegios internos y usuarios de acciones financieras críticas.
- No secretos en repo, logs o bundles cliente.
- No vulnerabilidades Critical/High sin remediar o excepción formal con mitigación, owner y expiración; Critical explotable bloquea release.
- Subprocesadores y data flows revisados.

### G2 — Integridad de datos y financiera
- Cero journal imbalance.
- Cero duplicación de efecto económico bajo reintentos y entrega duplicada.
- Cero posting no autorizado.
- 100% de asientos materialmente relevantes vinculados a evidencia, regla, actor, configuración y periodo.
- Auxiliares contra control accounts conciliados o excepciones materiales aprobadas.
- Ninguna operación externa marcada como confirmada por timeout.

### G3 — Cálculo y normativa
- Todas las reglas productivas tienen autoridad/fuente, jurisdicción, publicación, vigencia, alcance, versionado, aprobadores y golden tests.
- Reglas sin vigencia/applicability verificable bloquean la ruta afectada.
- Cálculos críticos reproducibles con snapshot.
- Declaraciones presentadas sólo con autorización y acuse verificable.

### G4 — IA
- Inventario y model card por caso de uso.
- Dataset holdout y challenge tests aprobados por clase/cliente.
- Medición de precision, recall, false acceptance, false rejection, abstention, overrides y drift.
- No AI-only authorization ni AI-only posting de alto impacto.
- Prompt injection, data leakage y herramienta no autorizada probados.
- Kill switch y fallback funcionales.

### G5 — Resiliencia
- Restore probado; RPO/RTO medidos.
- Retry, outbox/inbox, idempotencia y DLQ probados.
- Fallos de proveedor y timeout reproducidos.
- Plan de incidentes ensayado.

### G6 — Decisión y producción
- Sign-off de contabilidad, fiscal, seguridad, privacidad/legal, DBA/SRE y Product Owner, según módulo.
- Excepciones críticas cerradas.
- Rollback y feature flags probados.
- Monitorización, alertas y runbooks activos.
- Customer contract y notice listos.

## 3. Política de defectos

- P0: cross-tenant leakage, unauthorized payment/signature, ledger corruption, loss of audit evidence, systemic false tax output, unauthorized data export. Release block inmediato; incident response si está en producción.
- P1: error material en cálculo/registro, fallo de segregación, regla no vigente, backup no recuperable, data exposure limitada. Bloquea el módulo afectado hasta remediar.
- P2: degradación con workaround verificado, no afecta integridad y hay fecha/owner.
- P3: mejora no crítica.

## 4. Evidencia mínima por afirmación

Toda afirmación tiene:

- claim ID y alcance;
- requisitos vinculados;
- versión de código/configuración/regla;
- pruebas que la soportan;
- resultados firmados y timestamp;
- limitaciones/conocidas;
- owner y reviewer independiente;
- vigencia y fecha de reevaluación.

## 5. Aprobación

Un gate se aprueba únicamente con evidencia adjunta; no por checkbox manual sin run/test o referencia. La aceptación del riesgo residual la firma un rol autorizado y no puede convertir un defecto crítico de aislamiento o integridad en “aceptado” para producción.
