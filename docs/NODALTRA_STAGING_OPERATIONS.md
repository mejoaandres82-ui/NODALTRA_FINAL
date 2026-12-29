# NODALTRA — Staging aislado

## Recursos y límites

- Worker dedicado: \`nodaltra-api-staging\`.
- URL esperada: \`https://nodaltra-api-staging.nodaltra-mx.workers.dev\`.
- Supabase dedicado: \`nodaltra-staging\` (\`xsiwxnjrfnnlujgfctsn\`, PostgreSQL 17).
- Hyperdrive dedicado: \`CLOUDFLARE_STAGING_HYPERDRIVE_ID\`; nunca se reutiliza el binding de producción.
- No se utiliza R2 ni se crea infraestructura de pago.

## Configuración de GitHub

Crear o abrir GitHub → Settings → Environments → \`staging\`.

Secrets requeridos:
- \`CLOUDFLARE_API_TOKEN\`: token de Cloudflare con permisos mínimos sobre Workers y Hyperdrive.
- \`SUPABASE_PUBLISHABLE_KEY\`: clave \`sb_publishable_\` del proyecto staging (no la de producción).
- \`SUPABASE_STAGING_MIGRATION_DATABASE_URL\`: URI de PostgreSQL del proyecto staging con privilegios DDL; puerto 5432, base \`postgres\`, TLS habilitado. Preferir Session Pooler.
- \`SUPABASE_STAGING_BACKUP_DATABASE_URL\`: URI del proyecto staging con permisos de lectura para \`pg_dump\`.
- \`NODALTRA_STAGING_AGE_IDENTITY\`: clave privada age para recuperación del backup; nunca se guarda en el repositorio.

Variables requeridas:
- \`CLOUDFLARE_ACCOUNT_ID\`.
- \`CLOUDFLARE_STAGING_HYPERDRIVE_ID\`: ID del Hyperdrive conectado a \`db.xsiwxnjrfnnlujgfctsn.supabase.co\` y al usuario \`nodaltra_app\`.
- \`NODALTRA_STAGING_BACKUP_AGE_RECIPIENT\`: destinatario público age correspondiente a la clave privada anterior.

El rol runtime debe estar configurado previamente en staging como \`LOGIN NOSUPERUSER NOBYPASSRLS\`. El workflow verifica esas propiedades y se detiene antes de migrar si no se cumplen.

## Flujo automatizado

1. Verificar tests, build, contratos, migraciones y RLS en PostgreSQL efímero.
2. Si faltan variables de entorno, el job de staging se omite y deja una lista exacta de nombres faltantes; no modifica bases ni Workers.
3. Ejecutar el preflight de solo lectura en Supabase staging.
4. Comprobar que el rol runtime de staging sea login sin privilegios de superusuario ni bypass RLS.
5. Crear un backup staging cifrado con age y SHA-256.
6. Aplicar solo migraciones nuevas tras reconciliar los dos historiales.
7. Construir y desplegar con \`cf --mode staging\`.
8. Comprobar \`/healthz\`, shell y \`/readyz\` contra el Worker staging.
9. Publicar el backup cifrado como artefacto temporal de GitHub Actions (14 días).

El workflow nunca despliega desde \`main\`, nunca lee secretos del entorno \`production\`, nunca usa el Hyperdrive productivo y no ejecuta respaldos productivos.

## Migraciones e historial

El runner debe distinguir:
- A: migración nueva.
- B: ya aplicada con checksum idéntico o SQL idéntico registrado por Supabase; se adopta al ledger sin volver a ejecutarla.
- C: checksum diferente; bloquea.
- D: entrada inesperada; bloquea.
- E: nombre conocido con SQL diferente o ambigüedad; requiere conciliación manual.

No se actualizan checksums históricos para hacer pasar el preflight. La migración 023 se conserva en la versión SQL exacta registrada por Supabase.

## Rollback

Antes de modificar staging se crea un dump cifrado. La restauración se realiza únicamente sobre una base desechable aprobada con el script de restauración, clave age privada fuera del repositorio y confirmación explícita \`RESTORE_TO_EMPTY_OR_DISPOSABLE_DATABASE\`. El Worker anterior se conserva como versión de rollback desde Cloudflare.

## Estado esperado

La existencia del proyecto Supabase y de la configuración de código no acredita un despliegue. Considerar staging operativo únicamente después de que el workflow publique su resultado y el Worker real responda \`/healthz\` y \`/readyz\` conectando al Hyperdrive dedicado.
