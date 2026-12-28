# NODALTRA staging — migración y reconciliación de baseline

**Auditoría de solo lectura:** 2026-12-28  
**Proyecto:** \`nodaltra-staging\` · Supabase project ref \`xsiwxnjrfnnlujgfctsn\`  
**Estado:** no se ejecutaron migraciones, SQL de escritura, deploys ni cambios de configuración durante esta auditoría.

## Resumen

El código de la integración Agro/B2B está fusionado en \`main\` mediante PR #110. Las migraciones 036–039 están versionadas y pasaron la integración PostgreSQL/RLS en CI, pero **no deben aplicarse directamente sobre staging todavía**: la base fue creada con un ledger interno anterior y con migraciones adicionales registradas por Supabase bajo nombres/órdenes históricos.

El runner actual de NODALTRA lee \`public.nodaltra_schema_migrations\`, exige cada versión por nombre y compara su checksum con el archivo actual. El ledger de staging contiene 21 filas; solo 18 coinciden por nombre con el manifest actual de 39 migraciones. Hay tres versiones legacy cuyo nombre no coincide:
- \`015_business_model_profiles.sql\` frente a \`015_nodaltra_agro_business_profiles.sql\`
- \`016_operational_catalog_and_public_menu.sql\` frente a \`016_nodaltra_product_catalog_metadata.sql\`
- \`021_agro_reference_data_permissions.sql\` frente a las migraciones actuales \`021_agro_official_economic_intelligence.sql\` y \`024_agro_reference_data_permissions.sql\`

No se deben renombrar ni borrar esas filas históricas sin una conciliación documentada y sin conservar sus checksums.

## Estado de datos observado

Los siguientes conteos se obtuvieron mediante consultas de solo lectura:

| Área | Filas |
|---|---:|
| Perfiles de negocio autenticados | 0 |
| Catálogo NODALTRA | 0 |
| Unidades productivas | 0 |
| Ciclos productivos | 0 |
| Lotes Agro | 0 |
| Mermas | 0 |
| Inspecciones de calidad | 0 |
| Eventos de trazabilidad Agro | 0 |
| Ofertas / demandas / matches | 0 |
| Reservas Agro | 0 |
| Listados B2B / órdenes B2B | 0 |

Los datasets públicos de referencia sí tienen datos: 17 fuentes, 69 indicadores, 30 observaciones pecuarias y 11 cotizaciones mayoristas. Esos datos no deben borrarse, vaciarse ni reimportarse a ciegas como parte de la reconciliación.

## Tablas presentes y ausentes

El staging ya tiene la base de producción Agro/B2B (unidades, ciclos, lotes, calidad, pérdidas, trazabilidad, oferta, demanda, matching, reservas, listados y órdenes). No obstante, no existen todavía:
- \`nodaltra_flow_events\` y \`nodaltra_flow_run_refs\` (migración 034).
- \`nodaltra_agro_fulfillments\` (migración 036).
- \`nodaltra_agro_herd_batches\`, animales y tablas de eventos pecuarios detallados (migración 037).
- Los mecanismos de bloqueo y transferencia de hato incorporados por 038–039.

Las funciones transaccionales de reserva y transición B2B sí existen en el staging. Antes de cambiarlas se debe verificar su definición y su compatibilidad con el nuevo puente de fulfillment.

## Historial Supabase vs ledger NODALTRA

El historial \`supabase_migrations.schema_migrations\` contiene entradas de 2026-12-23 y 2026-12-26 con nombres antiguos o renumerados para partes de la inteligencia oficial, la red Agro/B2B y las vistas públicas. No es intercambiable con \`nodaltra_schema_migrations\`: uno registra migraciones ejecutadas por Supabase y el otro es el control de integridad que usa el runtime NODALTRA.

No se debe:
1. Insertar filas de migración en el ledger interno solo porque una tabla ya existe.
2. ejecutar todo el manifest otra vez sin identificar sus operaciones no idempotentes;
3. volver a sembrar los datasets oficiales si ya están cargados;
4. deshabilitar RLS o conceder acceso público para forzar la aplicación.

## RLS y seguridad

- No se encontraron hallazgos críticos en el análisis de seguridad de Supabase.
- El linter muestra 61 avisos \`auth_rls_initplan\` sobre evaluación repetida de funciones/current_setting en políticas RLS. Son recomendaciones de rendimiento; se deben planificar y probar por separado, sin modificar políticas tenant durante esta migración.
- Las tablas privadas Agro/B2B utilizan RLS y FORCE RLS en el staging examinado.
- El acceso de NODALTRA debe seguir por el runtime PostgreSQL interno y roles explícitos; no otorgar acceso anon/authenticated a tablas privadas.

## Plan seguro de reconciliación

1. Obtener/verificar un backup restaurable de \`nodaltra-staging\` (la conexión disponible no expone un catálogo de backups ni su última fecha, por lo que esta condición aún no puede confirmarse desde ChatGPT).
2. Recuperar el contenido exacto de las migraciones legacy de 015/016 y compararlo con el esquema actual. Preservar las filas legacy; añadir aliases canónicos al ledger solo si los checksums y los objetos demuestran equivalencia.
3. Mapear las migraciones oficiales y Agro que ya constan en Supabase history contra los archivos actuales de main. Verificar DDL, índices, funciones, triggers, policies, grants y datos fuente; no inferir equivalencia solo por nombre.
4. Aplicar únicamente los cambios realmente ausentes: especialmente 034, 035 y 036–039, dentro del runner NODALTRA y en transacciones versionadas.
5. Ejecutar pruebas con dos tenants: aislamiento de perfiles y lotes, reserva atómica, cancelación/liberación, fulfillment, despacho, recepción, venta final, RLS/FORCE RLS y permisos del rol runtime.
6. Confirmar que \`assertMigrationsCurrent\` reconoce todas las 39 migraciones y que backup/restore ha sido probado.
7. Solo entonces desplegar el Worker a staging. Producción requiere un release y autorización separados.

## Restricciones

Esta auditoría fue de solo lectura. No se aplicó ninguna migración, no se escribió en PostgreSQL, no se creó una rama Supabase (para evitar costos), no se modificó el Worker y no se tocó producción.
