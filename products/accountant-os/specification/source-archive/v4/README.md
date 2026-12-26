# NODALTRA Accounting OS — Blueprint v3.0

Especificación integral de ingeniería; no es software desplegado ni certificación contable/fiscal.

## Novedad principal de v3.0

Se agrega **M27 Continuous Update & Ecosystem Intelligence** para mantener actualizado el ecosistema declarado de cada entidad: normativa y fiscalidad, estándares contables, parámetros económicos, laboral y seguridad social, estados/municipios, regulación sectorial, APIs, proveedores tecnológicos, runtimes, dependencias, CVEs, modelos de IA, políticas de privacidad y políticas internas.

M27 detecta, captura, verifica, clasifica, mapea impacto, crea paquetes, prueba, solicita aprobaciones, programa vigencias, despliega por canary, supervisa y revierte/remedia. No aplica cambios de alto impacto por decisión autónoma de IA.

## Paquete

1. `NODALTRA_Accounting_OS_Master_Blueprint_v3.md` — arquitectura de producto base; ampliada en v3.0.
2. `Continuous_Update_Intelligence.md` — especificación M27.
3. `Update_Control_Tower_UI_Spec.md` — interfaz de supervisión de actualizaciones.
4. `updates/update_source_registry.csv` — fuentes y cadencias.
5. `updates/Current_Reference_Update_Snapshot_2026-12-17.md` — snapshot fechado de datos oficiales identificados.
6. `module_catalog.csv`, `task_catalog.csv`, `control_matrix.csv` y `tests/acceptance_scenarios.csv` — cobertura funcional.
7. `migrations/0003_continuous_update_intelligence.sql` — esquema de M27.
8. `schemas/data_dictionary.csv` — diccionario ampliado.
9. `contracts/` — contratos OpenAPI, eventos, módulos y JSON Schemas.
10. `validate_package_v3.py` — validación estática del paquete completo.

## Reglas de actualización

- “Todo el espectro” se interpreta como todas las fuentes relevantes a los perfiles de jurisdicción, actividad, régimen, fuerza laboral, marco contable, módulos y dependencias registradas; no como rastreo indiscriminado de toda la web.
- La publicación no siempre implica vigencia. Las fechas `announced_at`, `published_at`, `effective_from/to`, `observed_at`, `approved_at` y `activated_at` se almacenan separadas.
- Fuentes secundarias solo sirven como señal; la base legal debe fijarse en la fuente primaria correspondiente.
- NIF/IFRS y otras normas licenciadas requieren licencia para utilizar su texto completo.
- Software y modelos se fijan a versiones explícitas; no se despliega `latest` sin pruebas.
- Los cambios no reescriben asientos contabilizados, declaraciones presentadas, nóminas pagadas o periodos cerrados. Se crea una remediación controlada.

## Conteos

- Módulos: 27
- Tareas: 233
- Controles: 184
- Escenarios de aceptación: 447
- Fuentes M27: 27
- Tablas M27: 16
- Rutas API M27: 16
- Eventos M27: 14

## Validación y limitaciones

La validación del paquete es estática: verifica IDs, contratos, referencias, esquemas, tablas, columnas, índices y RLS del SQL. No ejecuta migraciones en una instancia PostgreSQL ni demuestra conectividad con organismos externos, ni constituye una prueba E2E. Antes de producción: ejecutar en PostgreSQL staging desechable, revisar DDL con DBA, desplegar conectores autorizados, probar cada source feed y validar reglas con profesionales habilitados.


## v4 — M28 Business Lifecycle & Accounting Initialization

Se añade el pathway de negocio nuevo (greenfield) y migración/cutover de negocio existente, incluyendo catálogo de cuentas, libros separados, saldos y auxiliares de apertura, capital/equity, bancos, AR/AP, inventario, activos, deuda, nómina, posiciones fiscales, contratos, conciliaciones y readiness gate.

Artefactos nuevos: `Day_Zero_Business_Onboarding_and_Opening_Balances.md`, `Day_Zero_Readiness_Checklist.md`, `Migration_and_Cutover_Spec.md`, `migrations/0004_business_lifecycle_initialization.sql`, `contracts/day-zero-schemas/`, y rutas/eventos M28.

Conteos base recalculados: 28 módulos, 268 tareas, 215 controles, 533 escenarios de aceptación, 145 tablas y 1,858 columnas. La validación continúa siendo estática hasta ejecutar migraciones y E2E en PostgreSQL real.


## v4.0 — Day-zero completado

M28 ahora incorpora 35 tareas, 31 controles y 86 pruebas de onboarding. Se agregan 3 tablas para requisitos aplicables, registros/inscripciones externas y mapeo de flujos operativos; se amplía el catálogo a 145 tablas, 98 rutas API y 94 eventos. Incluye perfiles de negocio greenfield y migración, primer periodo y gate de activación.

La validación es estática. Las migraciones deben ejecutarse en PostgreSQL staging y las pruebas runtime/E2E deben correrse antes de producción.


## Conteos verificados de v4.0

- 28 módulos.
- 268 tareas.
- 215 controles.
- 533 escenarios de aceptación (258 E2E, 261 INTEGRATION, 14 negative_security).
- 145 tablas / 1,858 columnas / 31 esquemas.
- 98 rutas API / 94 tipos de eventos.
- 22 fuentes normativas registradas.
