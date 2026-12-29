# NODALTRA Edge Application

Worker de aplicación Agro/B2B de NODALTRA: sirve la SPA mediante Static Assets y expone la API Hono en el mismo origen. Las rutas históricas de restaurante, cocina, pedidos, inventario de ingredientes y menú QR permanecen bloqueadas; no reemplaza Store, Menu ni el Control Node/SQLite local.

## Runtime

- Cloudflare Workers + Hono para HTTP, validación y autorización.
- Vite + Cloudflare Vite plugin para build reproducible.
- PostgreSQL es la autoridad. Hyperdrive administra el pool de conexiones al PostgreSQL externo. El Worker crea un cliente corto de \`pg@8.16.3\` por operación; no conserva un Node Pool global.
- Supabase Auth verifica contraseñas y rota refresh tokens. El Worker valida JWT asimétricos localmente mediante JWKS. No utiliza service_role.
- PostgreSQL RLS, memberships, roles, scope bindings y permisos autorizan tenant y location.
- El núcleo transaccional conserva contratos versionados, idempotencia, eventos append-only, Inbox/Outbox y aislamiento multiempresa; las rutas históricas de órdenes/restaurante no se exponen.
- El Worker no declara cron de cocina ni ejecuta proyecciones KDS. La observabilidad de flujos lee eventos confirmados y conserva las autoridades de datos por separado.
- El Control SQLite existente permanece en loopback y no se empaqueta en este Worker.

## Dependencias externas

Proyecto Supabase conectado: `https://upjnqzfwujoebzwekpiw.supabase.co`. Hyperdrive `nodaltra-postgres` ya está creado en Cloudflare y apunta al PostgreSQL de ese proyecto. No recrees estos recursos; conserva el ID configurado en GitHub Actions.

Variables y bindings:
- \`HYPERDRIVE\`: binding de Hyperdrive.
- \`SUPABASE_URL\`: \`https://upjnqzfwujoebzwekpiw.supabase.co\` (proyecto conectado para NODALTRA).
- \`SUPABASE_PUBLISHABLE_KEY\`: la clave \`sb_publishable_...\` de ese proyecto. Se envía únicamente en el encabezado \`apikey\`; el JWT del usuario viaja por separado en \`Authorization: Bearer\`. Nunca sustituyas esta clave por \`sb_secret_\` ni por \`service_role\`.
- \`APP_ORIGIN\`: origen HTTPS exacto del navegador; producción usa \`https://nodaltra-api.koffein.workers.dev\` y staging usa \`https://nodaltra.com\` (dominio personalizado vinculado al Worker staging).
- \`BOOTSTRAP_SECRET\`: secreto de un solo uso de al menos 32 bytes.
- \`CATALOG_SYNC_SECRET\`, \`CATALOG_SYNC_TENANT_ID\`, \`CATALOG_SYNC_LOCATION_ID\`: opcionales para sincronización firmada del catálogo.

El proyecto Supabase y el tipo de clave publishable ya están identificados. Configura ambos valores en el entorno del Worker; la clave publishable no concede privilegios de administrador, pero se mantiene fuera del repositorio para que la configuración sea reproducible por entorno. El preflight de deploy ahora rechaza claves que no comiencen con \`sb_publishable_\`.

Sirve \`/api/*\` en el mismo sitio/origen de la aplicación de navegador. Las cookies son HttpOnly, Secure y SameSite=Strict. No expongas credenciales administrativas, claves \`sb_secret_\`, contraseñas PostgreSQL ni secretos de bootstrap en Git, Vite ni el bundle del navegador.
## Configuración inicial

1. El proyecto Supabase y Hyperdrive ya existen; verifica su estado antes de realizar cambios de infraestructura.
2. El manifiesto activo aplica migraciones Agro/B2B: `015_nodaltra_agro_business_profiles.sql` y `016_nodaltra_product_catalog_metadata.sql` sustituyen en el runner a los nombres históricos restauranteros; la 035 impone el alcance Agro y bloquea perfiles/módulos de cocina. Los archivos históricos se conservan sin ejecutar ni borrar datos. Para futuras migraciones, usa una conexión propietaria separada:
   \`npm --prefix packages/nodaltra-postgres-command-ledger run migrate\`.
   Usa un rol runtime diferente, NOSUPERUSER, NOBYPASSRLS y sin propiedad de las tablas NODALTRA.
4. Configura \`CLOUDFLARE_HYPERDRIVE_ID\` para generar la configuración y crea en Cloudflare las variables/secrets de runtime. Usa secretos de Cloudflare para \`SUPABASE_PUBLISHABLE_KEY\`, \`BOOTSTRAP_SECRET\` y la firma de catálogo. La publishable key no es service_role.
4. Invita o crea el primer usuario desde Supabase Auth Dashboard. Inicia sesión en la aplicación y llama autenticado a \`POST /api/platform/bootstrap\` con \`bootstrapToken\`, \`tenantName\` y \`locationName\`. El endpoint crea tenant, sucursal, membership, rol owner y permisos en una transacción. Retira \`BOOTSTRAP_SECRET\` inmediatamente después.
6. Verifica `/healthz`, `/readyz`, `/api/auth/me`, lectura de inteligencia Agro, configuración explícita del giro y aislamiento RLS. No pruebes rutas KDS, pedidos, inventario de ingredientes ni menú QR: responden `404 VERTICAL_DISABLED`.

## Comandos

Requiere Node.js 22.23+.

\`\`\`sh
npm install --no-audit --no-fund
npm test
npm run build
npm run dev
\`\`\`

El deploy es fail-closed. Debe existir una conexión Hyperdrive real y valores de configuración de Supabase antes de ejecutar \`npm run deploy\`.

## Backups PostgreSQL cifrados en GitHub Actions

El flujo vigente utiliza GitHub Actions y artefactos cifrados con `age`. No requiere activar R2 ni agregar una tarjeta.

Configuración en GitHub → Settings → Secrets and variables → Actions:
- Secret `SUPABASE_BACKUP_DATABASE_URL`: URI PostgreSQL de Supabase con SSL y permisos de lectura para los esquemas/tablas que deban respaldarse.
- Variable `NODALTRA_BACKUP_AGE_RECIPIENT`: recipient público `age1...` correspondiente a una identidad privada generada y guardada fuera de GitHub.
- La identidad privada `age` se conserva offline y solo se usa para restaurar. Si se pierde, los respaldos no podrán descifrarse.

El workflow genera un dump PostgreSQL en formato custom, valida su estructura, cifra antes de subirlo, y verifica SHA-256/tamaño mediante un manifiesto. Los artefactos expiran a los 14 días.

**Aviso de privacidad:** este repositorio es público. Los artefactos de Actions pueden ser accesibles para personas con acceso de lectura al repositorio; por eso solo se sube el ciphertext cifrado, nunca dumps en claro, claves privadas ni credenciales. El nombre, tamaño y manifiesto del respaldo no son confidenciales. Si no se acepta esa exposición de metadatos/ciphertext, no debe ejecutarse este flujo mientras el repositorio siga público.

El schedule diario (06:17 UTC) crea únicamente respaldos cifrados cuando la configuración está completa. La ejecución manual (`workflow_dispatch`) desde `main` es el único camino de despliegue y requiere que `verify` y `backup` concluyan correctamente; el backup falla cerrado si faltan credenciales y acepta únicamente el proyecto Supabase principal. Un backup exitoso valida el dump cifrado, pero la recuperación de producción solo se considera probada tras restaurar en una base independiente y verificar sus datos.

Para restaurar, descarga el artefacto completo, extrae el dump cifrado y el manifiesto, y ejecuta `scripts/restore-postgres-from-artifact.sh` con `RESTORE_DATABASE_URL`, `BACKUP_ARTIFACT_DIR`, `NODALTRA_AGE_IDENTITY_FILE` y `RESTORE_CONFIRMATION=RESTORE_TO_EMPTY_OR_DISPOSABLE_DATABASE`. El script verifica manifiesto, nombre, tamaño y SHA-256 antes de descifrar y restaurar.

## Rate limiting

The Worker declares two native Cloudflare Rate Limiting bindings:

- `AUTH_LOGIN_LIMITER`: 10 login attempts per 60 seconds per Cloudflare client IP.
- `MUTATION_LIMITER`: 60 operaciones POST sensibles por 60 segundos y por IP de Cloudflare, compartiendo el bucket entre bootstrap, administración de perfiles, terminales e invitaciones. Las rutas de restaurante, comandos y el inventario de ingredientes se bloquean antes de llegar a autenticación o base de datos.

The middleware uses `cf-connecting-ip` supplied by Cloudflare and does not trust client-provided `X-Forwarded-For`. Requests over the threshold receive HTTP 429 with `Retry-After`. If a configured limiter fails, protected login/write paths fail closed with HTTP 503.

Cloudflare's in-Worker rate limiter is approximate and scoped to each Cloudflare location, not a globally strict counter. Treat it as an abuse-resistance layer, not as authorization, account-level fraud control or a billing quota. Keep the provider's own authentication protections and add zone-level WAF rules when a production hostname is configured. Local unit tests may omit bindings; production configuration declares both bindings unconditionally.

## API

- \`GET /healthz\`, \`GET /readyz\`
- \`POST /api/auth/login\`, \`POST /api/auth/refresh\`, \`POST /api/auth/logout\`
- \`GET /api/auth/me\`, \`GET /api/auth/scopes\`, \`GET /api/auth/bootstrap-status\`
- \`POST /api/platform/bootstrap\` (autenticado y de un solo uso)
- \`GET /api/devices\`, \`POST /api/devices/register\`, \`POST /api/devices/:deviceId/revoke\`
- `GET /api/agro/economic-intelligence?state=MX-QRO` (usuario autenticado + scope + `operations.read`; lectura de referencias INEGI/SIAP/SNIIM)
- `GET /api/agro/livestock?state=MX-QRO` (usuario autenticado + scope + `operations.read`; lectura de producción pecuaria SIAP e indicadores INEGI)
- `GET /api/members`, `POST /api/members/:membershipId/suspend`
- `GET /api/members/roles`, `GET /api/members/invitations`, `POST /api/members/invitations`, `POST /api/members/invitations/:invitationId/revoke`, `POST /api/members/invitations/accept`
- \`POST /api/catalog/sync\` (HMAC con timestamp)

El cliente no puede enviar tenant, actor, usuario ni permisos en el sobre de comandos. Los headers de tenant/location solo seleccionan el scope; PostgreSQL comprueba que el usuario tenga membership activo y permisos. El actor procede del JWT verificado.


## Administración de miembros

La migración 013 añade funciones SQL SECURITY DEFINER para listar miembros por alcance y suspender membresías. La lista exige team.manage y limita a Gerente a su sucursal (más miembros con alcance tenant); el Propietario puede ver toda la organización. La suspensión exige platform.organization.manage con binding tenant-wide, no permite suspender la propia sesión y protege al último propietario activo. El runtime recibe EXECUTE únicamente, nunca BYPASSRLS ni propiedad de tablas.

## Dispatcher multiempresa de eventos

La migración 012 instala la función PostgreSQL nodaltra_list_dispatch_scopes. Es SECURITY DEFINER, fija search_path, fuerza row_security=off y devuelve únicamente tenant/location IDs activos que tienen eventos order.accept vencidos en Outbox; nunca devuelve payloads. PUBLIC no puede ejecutarla; el runner concede EXECUTE al rol runtime. El rol de migración debe ser propietario/BYPASSRLS para crear esta función; el rol runtime sigue siendo NOSUPERUSER/NOBYPASSRLS y no propietario de tablas.


## Membresías e invitaciones

La migración 011 agrega invitaciones por organización con token aleatorio de 256 bits; PostgreSQL almacena únicamente SHA-256 del token, nunca el enlace en claro. Cada invitación tiene rol, alcance tenant/sucursal, expiración de siete días, revocación y aceptación de un solo uso. El invitado debe tener una cuenta Supabase Auth y confirmar el mismo correo al que se envió el enlace. El token viaja en el fragmento URL (#), no en query strings ni en solicitudes HTTP/Referer. El bootstrap crea roles Propietario, Gerente, Operador y Solo lectura. La gestión de equipo requiere team.manage; el Gerente puede invitar/revocar solo dentro de su sucursal y no puede asignar permisos que no posee. El Propietario puede invitar a toda la organización. El panel Equipo permite crear invitaciones, copiar el enlace y revocar pendientes. El envío de correo no está conectado: el propietario comparte manualmente el enlace generado. Los permisos del rol asignado no pueden superar los permisos que posee quien invita.

Endpoints: GET /api/members/roles, GET /api/members/invitations, POST /api/members/invitations, POST /api/members/invitations/:invitationId/revoke y POST /api/members/invitations/accept. La aceptación verifica el correo confirmado consultando Supabase Auth y crea membership + role binding + aceptación de invitación en una sola transacción.

## Inventario transaccional

El esquema histórico todavía conserva tablas de ingredientes, recetas, pedidos y tickets por compatibilidad; sus endpoints de órdenes, cocina y `/api/inventory/*` se bloquean antes de autenticar o consultar PostgreSQL. No se reutilizará el ledger de ingredientes como inventario agropecuario. El ledger Agro de existencias, lotes, entradas/salidas, mermas y trazabilidad requiere un contrato y tablas propios antes de habilitarse.

El futuro inventario Agro tendrá su propio flujo de alta de mercancía/lote, unidad comercial, saldo, ubicación, costo y movimientos trazables. Hasta que su ledger esté implementado y probado, el perfil usa `inventoryMode: none`; no se exponen endpoints ni botones de inventario de ingredientes.
## Velocidad y consistencia

- La carga inicial del navegador es independiente de PostgreSQL. La shell SPA y sus archivos hashados se sirven desde Static Assets; las rutas `/api/*`, `/healthz` y `/readyz` ejecutan el Worker.
- `APP_ORIGIN` debe coincidir exactamente con el origen público desde el que se sirve la SPA. Producción: `https://nodaltra-api.koffein.workers.dev`. Staging: `https://nodaltra.com`, vinculado como dominio personalizado al Worker `nodaltra-api-staging`; `WORKER_URL` continúa usando `https://nodaltra-api-staging.koffein.workers.dev` para smoke tests.
- Hyperdrive pooling reduce el costo de conexiones; no coloca automáticamente el Worker junto a PostgreSQL. Cuando conozcamos región de DB, configurar placement explícito.
- No cachear permisos, inventario, precios de confirmación, órdenes, caja ni estado de pagos.
- La capa de consulta mantiene límites de filas, sentencias parametrizadas, tiempos máximos y payloads acotados; no hay ejecución de tickets KDS.
- Consultas parametrizadas, límites de filas, tiempo máximo de consulta y tamaño acotado de payload.

## Modelos de negocio configurables

El paquete `@nodaltra/business-models` publica exclusivamente perfiles Agro y B2B: productores agrícolas, pecuarios y mixtos; cooperativas/acopiadoras; empaque/procesamiento; compradores mayoristas; proveedores de insumos; logística/cadena fría; distribuidores y redes agroalimentarias. Los perfiles parten solo con identidad y catálogo genérico, con mayoreo/recolección/entrega e inventario desactivado. Los módulos `orders_basic`, `kitchen_kds` e `inventory_ingredient_ledger`, así como los giros café/restaurante/panadería, no están disponibles ni pueden activarse desde API. Los perfiles se guardan por tenant con revisiones append-only y nunca se clasifican automáticamente.

## Límites declarados

- El primer usuario debe existir previamente en Supabase Auth. No se expone auto-registro público ni se almacenan contraseñas en NODALTRA.
- El Worker no programa despacho de cocina. El Outbox/Inbox conserva la entrega de eventos de dominio que sí estén dentro del alcance activo.
- El inventario Agro de mercancía, lotes, mermas y valoración sigue pendiente de su ledger dedicado; tampoco se habilitan todavía CFDI/PAC ni conexión bancaria. Las capacidades futuras no se muestran como módulos activos. No hay restore real de producción validado ni SLO/RPO/RTO garantizados.
- Las tablas históricas de pedidos, cocina e ingredientes se conservan sin borrado por compatibilidad y auditoría; las rutas están bloqueadas y no hay cron KDS. La interfaz/Control local de Koffein no forma parte del producto NODALTRA.
- Las cuotas gratuitas tienen límites, pausas y sin SLA. Recalcula costos antes de convertir un piloto gratuito en un servicio comercial dependiente.

## CI/CD y despliegue verificado

El workflow `.github/workflows/nodaltra-cloudflare-api.yml` ejecuta pruebas unitarias, compilación, presupuesto de assets, validación de scripts y pruebas PostgreSQL/RLS en PR y push a `main`. La producción solo se despliega mediante `workflow_dispatch` desde `main` y requiere que `verify` y un respaldo cifrado completo terminen correctamente.

Configuración requerida en GitHub → Settings → Secrets and variables → Actions:

- Secrets: `CLOUDFLARE_API_TOKEN`, `SUPABASE_PUBLISHABLE_KEY`. El secreto `BOOTSTRAP_SECRET` no forma parte del despliegue rutinario.
- Variables: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_HYPERDRIVE_ID`.

El job productivo se ejecuta únicamente desde `main`; los pushes no despliegan. `backup` valida que la URI de respaldo apunte al proyecto Supabase principal `upjnqzfwujoebzwekpiw`, puerto 5432/base `postgres`, cifra con `age`, y verifica SHA-256/tamaño antes de subir el artefacto. Si faltan `SUPABASE_BACKUP_DATABASE_URL` o `NODALTRA_BACKUP_AGE_RECIPIENT`, el dispatch falla y el deploy no corre. Después de ese gate, el job despliega la versión `cf` fijada, guarda secretos temporales fuera del repositorio y ejecuta `scripts/smoke-test-deployment.mjs`; `/readyz` debe confirmar conexión PostgreSQL real por Hyperdrive.

No se debe habilitar el despliegue hasta haber agregado y revisado los Secrets y Variables indicados. Nunca se deben guardar tokens, claves ni archivos `.env` en Git.


## Inteligencia económica Agro (referencias oficiales)

La migración 021 incorpora un corte de INPC, INPP, SIAP, PIBE, ITAEE, EAIM, canasta alimentaria y cotizaciones SNIIM del Mercado de Abasto de Querétaro. Consulta el diseño, los valores iniciales, fuentes y metodología en [NODALTRA Agro — inteligencia económica oficial](../../docs/NODALTRA_AGRO_OFFICIAL_ECONOMIC_INTELLIGENCE.md).

La ruta `GET /api/agro/economic-intelligence?state=MX-QRO` es de solo lectura, requiere sesión y `operations.read`, devuelve fechas de corte y conserva separados precios al consumidor, precios al productor y cotizaciones mayoristas. Los valores cargados son snapshots oficiales fechados, no un feed en tiempo real. Los conectores automáticos de actualización aún no están desplegados.


## Inteligencia pecuaria oficial

La migración 022 agrega `nodaltra_agro_ref_livestock_production`, con especies, productos, etapas, volumen, precio medio rural, valor, peso vivo/canal, sacrificio e inventario. La primera carga incluye valor SIACON 2025 nacional/Querétaro, volúmenes IVF de diciembre de 2025 y los indicadores oficiales de 2026. Ver [NODALTRA Agro — inteligencia pecuaria oficial](../../docs/NODALTRA_AGRO_LIVESTOCK_INTELLIGENCE.md).

La ruta `GET /api/agro/livestock?state=MX-QRO` es de solo lectura, requiere sesión, scope y `operations.read`. Conserva las unidades y periodos originales; no confunde INPC, INPP y precio medio rural. La descarga e importación completa del CSV municipal de cierre pecuario 2025 y la programación de actualizaciones quedan pendientes.
