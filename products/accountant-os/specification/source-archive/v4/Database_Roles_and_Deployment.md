# NODALTRA Accounting OS — roles, contexto transaccional y despliegue seguro

**Estado:** plantilla de despliegue; requiere revisión de DBA/seguridad y ejecución en staging. No representa credenciales ni grants completos de producción.

## 1. Principios de privilegio

- Los usuarios finales nunca se conectan directamente a PostgreSQL.
- Las credenciales de base de datos solo existen en servicios backend confiables.
- Ningún rol de aplicación es superusuario, dueño de tablas, `CREATEDB`, `CREATEROLE` o `BYPASSRLS`.
- Las migraciones se ejecutan con un principal separado del runtime.
- La identidad de organización/usuario se valida en el gateway y se establece en contexto transaccional local.
- No se conceden permisos DML genéricos sobre todo el esquema al runtime.
- Las escrituras de alto riesgo se exponen mediante funciones/servicios controlados; no se permite escribir directamente estados de aprobación o posting.
- RLS es defensa adicional, no sustituto de autorización de negocio y verificación de claims.

## 2. Roles lógicos

| Rol | Función | Restricciones |
|---|---|---|
| `nodaltra_schema_owner` | Principal no-login dueño de objetos. | No se usa por API. |
| `nodaltra_migrator` | Ejecuta migraciones aprobadas. | Credencial separada, acceso temporal. |
| `nodaltra_api_runtime` | API transaccional. | Sin `BYPASSRLS`; permisos por tabla/columna/función. |
| `nodaltra_worker_runtime` | Colas y workflows. | No autoriza acciones humanas. |
| `nodaltra_posting_executor` | Ejecuta funciones de aprobación/posting bajo contexto validado. | Solo funciones explícitas. |
| `nodaltra_auditor_readonly` | Consulta de auditoría autorizada. | Sin DML; RLS y scope. |
| `nodaltra_reporting_readonly` | Consulta de vistas/materializaciones aprobadas. | No lectura directa de datos sensibles sin justificación. |

## 3. Contexto de cada transacción

Después de validar JWT/sesión, usuario activo, membership, entidad y permiso, el backend inicia una transacción y establece valores locales:

```sql
BEGIN;
SELECT set_config('app.organization_id', :verified_organization_uuid, true);
SELECT set_config('app.user_id', :verified_user_uuid, true);
-- ejecutar comandos autorizados dentro de esta transacción
COMMIT;
```

El tercer argumento `true` hace que el contexto sea local a la transacción y evita contaminación entre conexiones de pool. Nunca se toma el tenant de un campo libre del body sin compararlo con los claims/membership validados.

## 4. Plantilla SQL de roles

La siguiente plantilla es ilustrativa. Un DBA debe adaptar grupos, proveedor de identidad, login roles, propiedad y grants específicos al entorno.

```sql
DO $$ BEGIN CREATE ROLE nodaltra_schema_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE nodaltra_migrator NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE nodaltra_api_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE nodaltra_worker_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE nodaltra_posting_executor NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE nodaltra_auditor_readonly NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE nodaltra_reporting_readonly NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Map environment-specific login principals into these NOLOGIN groups; never hardcode passwords here.
-- GRANT nodaltra_api_runtime TO <api_login_role>;
-- GRANT nodaltra_worker_runtime TO <worker_login_role>;
-- GRANT nodaltra_migrator TO <migration_login_role>;

-- Explicit execution grants for controlled posting functions only.
GRANT EXECUTE ON FUNCTION accounting.approve_journal_entry(uuid,uuid,uuid) TO nodaltra_posting_executor;
GRANT EXECUTE ON FUNCTION accounting.post_journal_entry(uuid,uuid,uuid) TO nodaltra_posting_executor;

-- No blanket GRANT ALL ON ALL TABLES. Generate a reviewed per-table/column permission migration
-- from the module privilege matrix after endpoint authorization and service ownership are implemented.
```

## 5. RLS and trust boundary

La migración 0001 habilita y fuerza RLS en las tablas con `organization_id`. Las políticas comparan contra `platform.current_organization_id()`. La API debe comprobar la membresía y permisos antes de fijar el contexto. Los endpoints administrativos, workers y funciones SECURITY DEFINER deben validar igualmente entidad, actor y alcance.

El valor GUC es confiable solo cuando el usuario de base de datos es una identidad de backend no expuesta directamente al cliente. Si un cliente pudiera ejecutar SQL arbitrario con la credencial de runtime, podría intentar asignar otro contexto; eso es un defecto de arquitectura que impide producción.

## 6. Funciones de posting

La migración 0002:

- valida el actor contra membership activo y contexto de organización;
- exige política de aprobación versionada cuando el workflow exige CP-09;
- aplica no-autoaprobación según `sod_constraints`;
- exige workflow aprobado y checkpoint snapshot vigente;
- vuelve a comprobar periodos, transacción, partida doble y decisión profesional requerida;
- enlaza `decision_case.snapshot_hash` con `journal_entries.source_snapshot_hash`;
- revoca ejecución pública de funciones privilegiadas.

El motor Workflow sigue siendo responsable de aplicar todos los pasos/roles/cantidades definidos en `approval_steps`, comprobar expiración, delegación y conflictos; la función DB es una segunda barrera y no reemplaza esa lógica.

## 7. Despliegue

1. Crear base de datos y extensiones en entorno de desarrollo.
2. Crear roles/grupos administrados.
3. Aplicar migración 0001.
4. Aplicar migración 0002.
5. Ejecutar pruebas de migración, RLS, posting, bloqueo y recuperación.
6. Crear grants por tabla/columna/función desde matriz revisada.
7. Ejecutar prueba de aislamiento con dos organizaciones y dos usuarios.
8. Ejecutar restore de backup y prueba de recuperación.
9. Habilitar telemetría/alertas.
10. Promover a staging, luego a producción por aprobación de release.

## 8. Limitación actual

La migración no se ha ejecutado en un servidor PostgreSQL en este entorno. El paquete contiene generación de DDL y validaciones estáticas, no certificación de sintaxis/operación PostgreSQL. Antes de producción se requiere aplicar las dos migraciones en staging real y pasar pruebas con el motor PostgreSQL de la versión elegida.
