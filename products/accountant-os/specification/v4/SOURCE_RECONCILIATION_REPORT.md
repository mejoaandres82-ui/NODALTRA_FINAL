# Reconciliación de fuentes Accountant Blueprint v4

Fecha: 2026-12-26  
Base de trabajo: `main` después de integrar PR #93  
Alcance: contratos OpenAPI, contratos por módulo y migraciones M27/M28.  
Naturaleza: cambio aditivo de especificación y esquema; no habilita producción.

## Resultado de contratos API

Se comparó `specification/source-archive/v4/contracts/openapi.yaml` contra `specification/v4/contracts/openapi.yaml`.

- Antes de la reconciliación: 73 rutas / 75 operaciones en la copia consolidada.
- Fuente v4: 98 rutas / 105 operaciones.
- Restauradas: 25 rutas / 30 operaciones.
- Estado esperado después del cambio: 98 rutas / 105 operaciones, con los mismos métodos y operationId que la fuente original.
- Las 15 rutas de M27 y las 10 rutas de M28 están asignadas a un único módulo propietario.
- La validación revisa operationId únicos, parámetros de ruta declarados y referencias locales `$ref`.

Los endpoints nuevos son contratos de API. No implican que existan sus handlers, workers o procesos de negocio en runtime. M27 y M28 continúan etiquetados como `SPECIFIED_NOT_IMPLEMENTED`.

## Reconciliación M27 — Continuous Update Intelligence

- Fuente y consolidado contienen las mismas 16 tablas.
- Las 11 tablas tenant-scoped del consolidado reciben RLS y FORCE RLS mediante el bloque dinámico de la migración 0003. Las tablas globales de registry/catálogo no se convierten en tablas tenant.
- La fuente tiene 14 índices. El consolidado ya tenía los dos índices únicos parciales de subscriptions y los índices ordinarios principales; la migración 0011 añade ocho índices de consulta que faltaban.
- El índice de fechas de parámetros del consolidado se conserva como `ix_update_params_key_dates`, equivalente en columnas al índice fuente `ix_parameter_versions_key_dates`; no se duplica.

## Reconciliación M28 — Business Lifecycle & Accounting Initialization

- La fuente contiene 18 tablas; el consolidado tenía 17.
- La migración 0011 restaura `onboarding.accounting_templates`, con clave por organización, versión, payload de plan de cuentas/políticas y RLS + FORCE RLS.
- Se restaura el índice `ix_open_inventory_item`.
- Se identificaron 80 campos de la fuente ausentes en 11 tablas consolidadas. La migración 0011 los incorpora como columnas nullable, sin eliminar las columnas actuales.
- No hay backfill automático de importes, fechas, IDs o documentos. En particular, no se convierten códigos a IDs, saldos desconocidos a cero, ni campos parecidos en equivalencias implícitas.
- Se conserva el esquema consolidado existente (incluidos sus campos y restricciones) y se agregan los campos fuente para que las rutas futuras puedan capturar la información completa. Las equivalencias y reglas de obligatoriedad deben cerrarse en el servicio M28 y en pruebas de aceptación antes de activar el módulo.

## Decisiones de seguridad y compatibilidad

1. No reemplazar 0003/0004 por los ZIP: ambos son snapshots originales y permanecen sin modificar en `source-archive`.
2. No retirar columnas actuales ni ejecutar transformaciones destructivas.
3. Aplicar RLS + FORCE RLS al nuevo catálogo tenant-scoped `accounting_templates`.
4. No conceder privilegios de tabla al rol `nodaltra_api_runtime` para `accounting_templates` mientras el módulo no tenga handlers revisados.
5. Ejecutar la nueva migración después de 0010; CI la aplica sobre PostgreSQL 17 limpio.
6. El test PostgreSQL verifica 29 tablas M27/M28 con RLS + FORCE RLS, los 80 campos reintroducidos, nueve índices y la política de `accounting_templates`.

## Puertas que siguen abiertas

Esta reconciliación cierra la brecha estructural de la especificación y preserva los datos, pero no certifica Accountant para producción. Siguen pendientes:
- Implementación real de los handlers/servicios para M27/M28 y pruebas E2E de cada endpoint.
- Reglas de obligatoriedad, backfill/mapeo semántico y validaciones de los 80 campos restaurados.
- Pruebas contables golden, reconciliaciones reales y validación profesional de plantillas/saldos de apertura.
- Pruebas de restauración, pentest/SAST independiente, monitoreo y operación de incidentes.
- PostgreSQL dedicado, Hyperdrive dedicado, OIDC/CORS reales y release preflight.

No cargar datos reales ni activar automatizaciones de posting a partir de este PR. El import original y este cierre de especificación son etapas de ingeniería, no una certificación de exactitud contable, fiscal o de seguridad.
