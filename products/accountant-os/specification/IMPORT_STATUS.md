# Estado de importación y ejecución

## Incorporado en GitHub

- Blueprint maestro v4 y documentos consolidados de Day Zero, readiness, Decision Workbench, cutover, actualización continua y Update Control Tower.
- Migraciones de trabajo SQL 0001–0014:
  - 0001: esquema base (incluye corrección de constraint duplicado).
  - 0002: privilegios y posting controlado.
  - 0003: Continuous Update Intelligence / M27.
  - 0004: inicialización del ciclo de negocio / M28.
  - 0005: requisitos y flujos Day Zero.
  - 0006: seguridad de runtime, contexto de tenant, permisos, RLS, idempotencia, audit/outbox.
  - 0007: referencias documentales administradas por el cliente.
  - 0008: invitación de un solo uso e intake inicial.
  - 0009: notificaciones internas y escalamiento.
  - 0010: ingestión de eventos idempotentes desde NODALTRA Agro.
  - 0011: reconciliación aditiva de campos/índices fuente M28 y `accounting_templates`.
  - 0012: privilegios mínimos de runtime para captura Day Zero; estados draft/collecting forzados por triggers.
  - 0013: referencia tenant-scoped a documento de balance de comprobación administrado por el cliente.
  - 0014: reglas Day Zero versionadas tenant-scoped, fuentes oficiales, verificación independiente, aprobación separada y evaluación determinista.
- API Worker OIDC/JWKS: health, memberships, legal entities y recepción documental en cuarentena.
- Pruebas PostgreSQL 17 de migraciones, esquema, RLS, aislamiento y auditoría.
- Typecheck y pruebas unitarias de API.
- Ruta comercial inicial y workflow manual de despliegue con controles previos.
- Referencia de procedencia y SHA-256 de los dos paquetes originales y los 106 archivos en `specification/source-archive-provenance/`.

## Importación de bytes originales: verificación de rama

Los ZIP originales y sus 106 archivos (80 v4 y 26 Trust & Integrity) se incorporaron en esta rama conservando sus rutas internas. Los 108 SHA-256 del manifiesto original se verificaron contra los bytes extraídos y ambos validadores estáticos finalizaron en PASS. La verificación posterior al push se completó desde un checkout remoto limpio: 108/108 SHA-256 coinciden y ambos validadores estáticos pasan. La rama está lista para revisión en PR; main no se modifica automáticamente.

- ZIP v4: 416,303 bytes; SHA-256 `c669f1bdb444e7bb004e3c17d80011dc273ec57903e2a86b207a5da319666b91`.
- ZIP Trust & Integrity: 58,652 bytes; SHA-256 `f510f1612a7324a0d950d33785df0097d7faf840234fe3f8133165c6e2a544ea`.
- 106 archivos extraídos; 2,113,816 bytes de contenido.
- Manifiesto por archivo: `specification/source-archive-provenance/SHA256SUMS.original.txt`.
- Reconciliación técnica posterior: `specification/v4/SOURCE_RECONCILIATION_REPORT.md`; CI valida paridad OpenAPI y PostgreSQL valida la migración aditiva 0011.

La importación de las fuentes originales queda documentada en este repositorio; los ZIP, archivos extraídos, manifiesto y reporte de ejecución se conservan como evidencia de procedencia.

### Hallazgos de reconciliación

- OpenAPI v4 reconciliado: 98 rutas / 105 operaciones. Se restauraron las 25 rutas y 30 operaciones que faltaban en la copia consolidada. La asignación de 15 rutas M27 y 10 rutas M28 queda validada por `tools/validate_source_reconciliation.py`.
- Migración 0001, Continuous Update Intelligence y el snapshot 2026-12-17 coincidieron byte por byte; otras copias consolidadas deben revisarse con diffs exactos.
- Las migraciones 0003/0004 no son byte-equivalentes a los snapshots fuente; se reconciliaron sin reemplazo destructivo. M27 conserva sus 16 tablas y sus 11 políticas tenant RLS/FORCE RLS; se añaden ocho índices que faltaban. M28 recupera `accounting_templates`, completa 18 tablas y restituye 80 campos fuente mediante la migración aditiva 0011. Los campos reintroducidos quedan nullable y sin backfill automático hasta implementar el servicio y validar sus reglas de obligatoriedad. Detalle: `specification/v4/SOURCE_RECONCILIATION_REPORT.md`.
- El validador versionado `validate_package_v4.py` es el gate v4. El `validate_package.py` no versionado conserva expectativas históricas; no usarlo como gate v4.

## Alcance runtime M28 (primer corte)

Se añadió una capa inicial de handlers Day Zero para crear/consultar/editar casos, enviar referencias documentales a requisitos ya existentes, registrar lotes de apertura en draft, capturar metadatos de registros externos sin verificarlos, crear mapeos de flujo en draft y consultar readiness fail-closed. La activación está deshabilitada (409). No se generan automáticamente requisitos legales, no se importan/concilián líneas ni se contabilizan saldos; M27 sigue sin handlers. Ver `docs/DAY_ZERO_RUNTIME_FOUNDATION.md`.

## Motor de reglas Day Zero (M28)

- Las organizaciones pueden crear versiones de reglas; cada versión incluye jurisdicción, vigencia, dominio, evidencia requerida y condiciones de aplicabilidad.
- Sólo se aceptan fuentes HTTPS bajo dominios oficiales *.gob.mx, identificador público y hash SHA-256 del snapshot que el autor declara haber capturado.
- El autor no puede verificar su propia fuente. El aprobador final debe ser una tercera persona, distinta del autor y de cualquier verificador de la fuente. Las decisiones son append-only.
- Una versión enviada queda congelada. Para cambiarla se crea una nueva versión; las anteriores permanecen como historial.
- El evaluador sólo procesa versiones aprobadas, con al menos una fuente verificada, en la jurisdicción y fecha de corte del caso.
- El DSL está limitado a all con operadores eq e in sobre una lista allowlisted de campos de businessProfileSnapshot y taxProfileSnapshot. Campo faltante = unknown y bloquea readiness.
- No hay leyes/reglas precargadas, crawling de fuentes, interpretación jurídica por IA, generación de obligaciones oficiales ni certificación legal. Cada tenant aporta reglas candidatas y una persona profesional valida la fuente y el contenido.
- Evidencias documentales, waivers, importación de balanza, conciliación, posting y activación siguen siendo gates separados.
- Unit tests: apps/api/test/requirement-rules.test.ts; PostgreSQL grants/RLS: tests/postgres/requirement-rule-engine.sql.

## Estado de runtime

- Las PR de foundation API/M27/M28, ruta al primer cliente y pipeline de despliegue están integradas en `main`.
- CI de API, validación estructural y PostgreSQL 17 pasó en el último commit de main.
- Worker `nodaltra-accounting-api`: no desplegado todavía.
- El deploy de producción es manual y está protegido por preflight. Sigue bloqueado hasta provisionar PostgreSQL dedicado vacío, Hyperdrive dedicado y OIDC/CORS reales. R2 permanece deliberadamente fuera del alcance activo: el flujo usa referencias y metadatos mientras el archivo permanece en el proveedor del cliente; no requiere bucket, binding ni gasto de almacenamiento.
- No se reutiliza el Worker `nodaltra-api` ni el Hyperdrive compartido `nodaltra-postgres`.

## Producto y operación aún no completos

No está completo el sistema contable de 28 módulos. Faltan portal/UI de clientes y contadores, posting contable, cierres, cálculo/impuestos, nómina, conectores SAT/CFDI/bancos/IMSS, escaneo antimalware, aceptación documental, pruebas golden contables, integración/E2E, prueba de restore, pentest, monitoreo operativo y revisión profesional.

Consultar `docs/PRODUCTION_LAUNCH.md`. No introducir datos reales de clientes hasta cerrar los controles anteriores. Las rutas M28 en draft no equivalen a un proceso Day Zero completo ni autorizado para operar.

