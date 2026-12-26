# Trust & Integrity Control Tower — UI Specification

## 1. Purpose

Una interfaz operativa para el equipo de seguridad, SRE, control interno, contabilidad y responsables de privacidad. No es una pantalla decorativa: cada indicador debe provenir de ejecución real, pruebas firmadas, configuración versionada o evidencia verificable.

## 2. Roles y vistas

- Security Admin: riesgos, identidades, llaves, incidentes, vulnerabilidades y proveedores.
- Privacy Owner: actividades de tratamiento, consentimientos/avisos, derechos, retención, transferencias y subprocesadores.
- Controller/Accountant: exactitud de operaciones, excepciones, decisiones, reconciliaciones y reglas.
- Release Manager: gates, pruebas, defectos, versiones y rollback.
- Customer Admin: sólo el estado y evidencia compartible de su propia organización.
- Auditor: lectura restringida, trazabilidad, evidencias y cambios; sin DML.

## 3. Panels

### A. Security Posture

- Cobertura MFA por clase de usuario.
- Roles privilegiados activos, JIT y expiraciones.
- Intentos cross-tenant permitidos/denegados.
- Estado RLS/FORCE RLS por tabla y excepción aprobada.
- Hallazgos SAST/SCA/DAST/pentest por severidad y antigüedad.
- Secretos/llaves próximos a rotación.
- Exportaciones masivas y anomalías.
- Accesos de soporte activos y expirados.
- Subprocesadores aprobados y cambios pendientes.

### B. Privacy & Data Protection

- Inventario de datos y sistemas de tratamiento.
- Clasificación por tenant y módulo.
- Retención y legal holds.
- Solicitudes de derechos pendientes.
- Transferencias y remisiones.
- Estado de DPAs/avisos/consentimientos.
- Incidentes y notificaciones.

### C. Financial Integrity

- Asientos bloqueados/descuadrados (debe ser cero posting descuadrado).
- Posting duplicado detectado (cero efecto duplicado).
- Operaciones sin evidencia o linaje.
- Diferencias de submayores y bancos.
- Excepciones materiales abiertas y vencidas.
- Operaciones con regla/configuración vencida.
- Reversiones y correcciones pendientes.
- Cierres con condiciones incumplidas.

### D. AI Assurance

- Modelo/versión/prompt por caso de uso.
- Precision, recall, false acceptance, false rejection, abstention.
- Overrides/reversals por clase.
- Drift y degradación.
- Casos adversariales y prompt injection.
- Herramientas/permisos concedidos.
- Estado de kill switch y fallback.

### E. Recovery & Resilience

- Último backup y resultado de integridad.
- Último restore real y sus RPO/RTO observados.
- Estado de colas, dead-letter queues, workflows pendientes.
- Estado de proveedores externos.
- Simulacros y acciones correctivas.

### F. Release Assurance

- Gates G0–G6 por release.
- Requisitos, módulos, controles y tests sin trazabilidad.
- Defectos P0/P1 abiertos.
- Aprobaciones pendientes.
- Excepciones aceptadas con owner y expiración.
- Hash del artefacto y SBOM.

## 4. Reglas de visualización

- No usar un único porcentaje global de “seguridad” o “precisión”. Mostrar cada dimensión y su población.
- Separar `PASS`, `WARN`, `REVIEW`, `BLOCK`, `UNKNOWN` y `NOT_APPLICABLE`.
- `UNKNOWN` nunca se presenta como PASS.
- Un control sin ejecución vigente se muestra como `STALE/UNKNOWN`.
- La evidencia indica timestamp, build, versión de regla y periodo.
- Mostrar tendencia y antigüedad, no sólo el estado actual.
- Filtrar por tenant sólo después de comprobar permisos; nunca exponer comparativas entre clientes que revelen datos de otros.

## 5. Customer Trust Center

El administrador del cliente puede consultar:

- ubicación/región contratada, subprocesadores y versión de DPA;
- controles que aplican a su plan y su estado;
- resumen de últimos restores/pentest/auditorías que se permita compartir;
- incidentes que afectaron a su organización y comunicaciones;
- exportaciones y sesiones de soporte relacionadas con su tenant;
- versiones/reglas relevantes para sus operaciones;
- evidencias de controles y reconciliaciones;
- limitaciones y alcance de las afirmaciones.

No mostrar detalles de vulnerabilidades explotables, datos internos de otros clientes, llaves, logs sensibles o reportes confidenciales de terceros.

## 6. Acceptance criteria de la interfaz

- Cada indicador se obtiene de una fuente registrada; no hay números hardcoded.
- `UNKNOWN`/datos stale nunca se colorean ni se describen como “seguro”.
- El click-through muestra la evidencia y el control subyacente.
- Cada acción sensible requiere autorización y queda auditada.
- El customer view está probado con dos tenants y no filtra información.
- Se mide accesibilidad y se prueban vistas para roles distintos.
