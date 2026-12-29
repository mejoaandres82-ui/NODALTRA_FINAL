# NODALTRA staging: despliegue aislado

## Destino y límites

El workflow publica exclusivamente:
- Supabase staging: xsiwxnjrfnnlujgfctsn
- Cloudflare Worker: nodaltra-api-staging
- Origen del navegador (APP_ORIGIN): https://nodaltra.com
- URL técnica del Worker y smoke tests: https://nodaltra-api-staging.koffein.workers.dev
- Hyperdrive: nodaltra-postgres-staging
- Rol PostgreSQL runtime: nodaltra_staging_runtime, miembro de nodaltra_app

El workflow de staging corre pruebas en cada push. Las operaciones remotas solo se habilitan por dos vías explícitas: workflow_dispatch con confirm_staging=true cuando el archivo también esté disponible desde la rama por defecto, o un commit cuyo mensaje incluya exactamente [deploy-staging]. Un push ordinario nunca migra la base ni despliega. No despliega a nodaltra-api, no modifica el Hyperdrive productivo y no fusiona el PR.

## Preparación de GitHub

En GitHub → Settings → Environments → staging:

1. Crea el secreto SUPABASE_STAGING_MIGRATION_DATABASE_URL con la URI de Supabase → Connect → Session pooler para nodaltra-staging:
   - host *.pooler.supabase.com
   - usuario postgres.xsiwxnjrfnnlujgfctsn
   - puerto 5432
   - base postgres
   - TLS sslmode=require, verify-ca o verify-full
   - sustituye el placeholder por la contraseña administrativa y codifica caracteres reservados de URI.
2. El entorno staging necesita el secreto CLOUDFLARE_API_TOKEN y la variable CLOUDFLARE_ACCOUNT_ID. El token debe incluir Workers Scripts Edit y Hyperdrive Edit.
3. La variable NODALTRA_STAGING_BACKUP_AGE_RECIPIENT debe contener el recipient público age1... cuya identidad privada se conserva fuera de GitHub.

El workflow reutiliza la URI administrativa de staging para generar un snapshot PostgreSQL cifrado previo a la migración; no se necesita una segunda URI de backup. La clave SUPABASE_PUBLISHABLE_KEY es pública a nivel de cliente, pero se conserva como secreto de entorno para que el build no la incruste desde variables locales.

## Configuración asistida desde Windows PowerShell

En la raíz del checkout de esta rama:

1. Instala las herramientas locales: GitHub CLI y age. En Windows, age se instala con `winget install --id FiloSottile.age -e`.
2. Autentica GitHub CLI con `gh auth login`. La cuenta debe ser administradora del repositorio para escribir secretos y variables del entorno.
3. Ejecuta:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\apps\nodaltra-api\scripts\configure-staging-github-environment.ps1
```

El asistente genera la identidad privada age fuera del repositorio en `%LOCALAPPDATA%\NODALTRA\age\nodaltra-staging-identity.txt`, restringe su ACL al usuario actual y guarda el recipient público en GitHub. Conserva un respaldo seguro de esa identidad privada: será necesaria para descifrar los artefactos de backup. Nunca la subas a GitHub.

El asistente obtiene del código el Account ID de Cloudflare y la clave publishable activa de Supabase. Solo solicita de forma oculta el API Token de Cloudflare y la URI administrativa del Session Pooler de staging. Valida que la URI use el host pooler, usuario `postgres.xsiwxnjrfnnlujgfctsn`, puerto 5432, base `postgres` y TLS. Envía los secretos a `gh secret set` mediante STDIN, sin colocarlos en argumentos; verifica los nombres guardados sin leer ni mostrar sus valores.

El API Token de Cloudflare debe limitarse a esta cuenta y tener permisos de cuenta `Workers Scripts Write` y `Hyperdrive Write`. La cuenta verificada es `3c070791c83beccd83e0a5cdaa05902e`.

El asistente crea el entorno `staging` solo si aún no existe. **No despliega, no migra la base y no activa el job remoto**. La ejecución de despliegue se autoriza por separado con un commit deliberado que incluya `[deploy-staging]` y un cambio real en una ruta monitorizada.

## Supabase Auth

Antes de probar registro y confirmación de correo, añade este redirect a la allow-list de Auth del proyecto staging:

https://nodaltra.com/campo

No cambies el Site URL ni la configuración Auth del proyecto productivo.

Cloudflare ya creó la zona gratuita `nodaltra.com`, vinculó el dominio personalizado `nodaltra.com` al Worker `nodaltra-api-staging` y generó el registro AAAA proxied `100::` de solo lectura. La zona sigue `pending`: el dominio todavía usa los nameservers originales de Porkbun. Para activarlo, reemplaza en Porkbun los cuatro nameservers actuales por `koa.ns.cloudflare.com` y `surina.ns.cloudflare.com`. No cambies ni elimines registros de correo si existen: revisa/recrea MX, SPF, DKIM y DMARC en Cloudflare antes de mover la delegación. Cuando Cloudflare marque la zona `active`, validaremos certificado, `https://nodaltra.com/healthz`, `https://nodaltra.com/readyz` y login. El hostname técnico `https://nodaltra-api-staging.koffein.workers.dev` se conserva exclusivamente para smoke tests de infraestructura.

## Ejecución

1. Actions → NODALTRA isolated staging.
2. Selecciona la rama feat/nodaltra-field-evidence-integration-20261228.
3. En esta rama, autoriza una ejecución remota solo mediante un commit deliberado cuyo mensaje contenga [deploy-staging] y que incluya un cambio real dentro de una ruta monitorizada: apps/nodaltra-api/**, packages/nodaltra-postgres-command-ledger/**, packages/nodaltra-producer-evidence/**, packages/nodaltra-problem-resolution/** o .github/workflows/nodaltra-staging.yml. Un cambio exclusivamente documental no dispara el workflow. Cuando el workflow quede disponible en la rama por defecto, también se podrá usar workflow_dispatch y marcar confirm_staging=true.

El flujo instala pg_dump/pg_restore 17 desde el repositorio oficial de PostgreSQL para coincidir con el servidor 17 de staging; valida el destino, toma un snapshot cifrado, crea un login runtime separado, adopta migraciones históricas solo cuando el SQL coincide exactamente, aplica migraciones nuevas después del preflight, crea/reconcilia Hyperdrive con TLS verify-full, despliega el Worker y comprueba /healthz, la shell y /readyz.

nodaltra_app permanece NOLOGIN, NOSUPERUSER y NOBYPASSRLS. nodaltra_staging_runtime es LOGIN, INHERIT, NOSUPERUSER, NOBYPASSRLS y no posee tablas protegidas. La contraseña temporal se genera en cada ejecución, se guarda en Hyperdrive y nunca se imprime en logs.

## Criterios pendientes antes de un piloto real

Un build correcto, una base migrada y /readyz exitoso no prueban aislamiento funcional entre empresas. Antes de abrir un piloto real deben comprobarse con tenants sintéticos:
- dos tenants y sucursales distintos;
- lecturas y escrituras cruzadas denegadas por RLS;
- cada productor solo ve sus solicitudes y mensajes;
- señales sensibles limitadas al autor y al rol autorizado;
- confirmación real de correo en Supabase Auth;
- restauración de un backup en una base desechable.

No se cargan productores reales, no se publican ofertas ni se contactan compradores. Restaurant OS permanece fuera del alcance activo.
