# NODALTRA Accounting OS

**Estado:** foundation técnico ejecutable en GitHub; todavía no es un producto contable completo ni está habilitado para producción.

## Qué funciona en el repositorio

- API Cloudflare Worker con autenticación OIDC/JWKS, contexto de organización y autorización basada en membresía/permisos.
- Descubrimiento de membresías y entidades legales.
- API de documentos: referencias HTTPS privadas al almacenamiento del cliente, listado filtrado y consulta de metadatos con permisos `document.read` / `document.read_own`.
- Portal web en `apps/portal`: login OIDC/PKCE, workbench documental y circuito de alta de clientes por enlace de un solo uso, checklist inicial de 7 documentos, recepción por referencia externa, revisión del despacho y centro de alertas interno con vencimientos y escalamiento. El build incluye cabeceras de seguridad; el workflow de producción limita `connect-src` a los orígenes HTTPS de API y OIDC configurados.
- Migraciones PostgreSQL 0001–0014, incluyendo Continuous Update Intelligence (M27), Day Zero / ciclo de negocio (M28), seguridad/runtime, referencias documentales, intake, notificaciones e integración de eventos Agro.
- Pruebas PostgreSQL 17 de migraciones, esquema, RLS, aislamiento entre tenants, auditoría append-only y despacho idempotente de notificaciones.
- Pruebas unitarias y typecheck de la API, más assertions PostgreSQL para invitaciones, notificaciones, RLS y privilegios mínimos.
- Workflow de despliegue manual protegido por preflight de base dedicada, Hyperdrive y OIDC; R2 está fuera del alcance activo.

## Qué no está terminado

El portal actual es una primera superficie documental, no el sistema contable completo. M27 sigue como especificación/contratos y no tiene handlers runtime. M28 ya tiene una primera base de handlers Day Zero: casos collecting, actualización de perfil acotada, lectura de requisitos, envío de referencias documentales, lotes iniciales draft, registros externos no verificados, mapeos draft y evaluación de readiness fail-closed. La activación responde 409 hasta que existan el motor de requisitos, revisión profesional, reconciliación de saldos y controles de posting. Las migraciones 0012–0013 añaden permisos mínimos y referencias de documentos administrados por el cliente. La migración 0014 incorpora reglas Day Zero tenant-scoped con versionado, fuentes oficiales `*.gob.mx`, verificación de fuente por una persona distinta del autor y aprobación final por una tercera persona distinta tanto del autor como del verificador. El evaluador admite sólo condiciones `all` + `eq`/`in` sobre campos de perfil permitidos; un campo ausente produce `unknown` y bloquea readiness. No hay obligaciones legales precargadas ni inferidas. La verificación de evidencias, waivers, saldos y activación siguen pendientes. Los 80 campos fuente de 0011 siguen nullable y sin backfill. El onboarding de clientes por invitación y checklist documental está integrado en main y validado por CI. Todavía faltan la provisión inicial de la organización y del personal del despacho, envío automático de correo/WhatsApp/SMS y confirmaciones de entrega, verificación de permisos del proveedor de archivos, OCR/lectura documental, contabilización/asientos, cierres, impuestos, nómina y conectores SAT/CFDI/bancos/IMSS. La identidad real, base dedicada, Hyperdrive y hosting de producción aún no están conectados. Las alertas de vencimiento y revisión se entregan dentro del portal cada 15 minutos; la invitación se comparte copiando el enlace o abriendo WhatsApp. No se afirma que exista envío externo automático. El alcance real del primer corte M28 está descrito en [DAY_ZERO_RUNTIME_FOUNDATION.md](docs/DAY_ZERO_RUNTIME_FOUNDATION.md); incluye un motor controlado de reglas configurables. Se añadió un paquete informativo de fuentes y candidatos fiscales de México 2026, con cobertura inicial AGAPES, pero no es un catálogo legal aprobado ni activa obligaciones, cálculos o declaraciones. Cada regla requiere archivo oficial con hash verificado, revisión independiente y aprobación profesional. No incluye importación/reconciliación de líneas ni activación. R2 está deliberadamente desactivado y no es requisito del primer modo: el cliente conserva los archivos en su proveedor y Accountant OS registra únicamente referencias y metadatos. No usar enlaces públicos ni cargar datos reales hasta cerrar las puertas de identidad, base de datos, permisos y privacidad.

## Fuentes y especificaciones

- `specification/v4/`: especificación de trabajo y migraciones incorporadas.
- `specification/assurance/`: invariantes, verificación y puertas de release.
- `specification/trust-integrity/`: controles, privacidad, exactitud financiera y recuperación.
- `history/v2/` y `history/v3/`: historia de especificaciones.
- `specification/IMPORT_STATUS.md`: estado de importación íntegra de los paquetes fuente originales.

## Ejecutar verificaciones locales

Desde `apps/api/`:

```bash
npm install
npm run typecheck
npm test
```

En PostgreSQL 17, consulta el workflow raíz `.github/workflows/nodaltra-imported-products.yml`, que aplica migrations 0001–0015 y ejecuta pruebas de aislamiento, RLS y reconciliación de la fuente v4. El backup/restore sintético también se valida en CI.

## Despliegue controlado

Los workflows activos están en la raíz: `.github/workflows/deploy-accounting-staging.yml` y `.github/workflows/deploy-accounting-api.yml`. Ambos son `workflow_dispatch`, exigen confirmación booleana y usan los GitHub Environments `staging` y `production`. Consulta [docs/PRODUCTION_LAUNCH.md](docs/PRODUCTION_LAUNCH.md). El deploy de producción es manual; necesita un PostgreSQL dedicado vacío, Hyperdrive dedicado y un proveedor OIDC real; el modo actual no usa R2. No reutilizar la base de otro Worker. CI verde no equivale a certificación contable ni autorización de producción.


## Estrategia de startup 2027–2028

- [Blueprint de startup, mercado y modelo de negocio](docs/STARTUP_BLUEPRINT_2027_2028.md)
- [Mapa de producto y 28 capacidades](docs/PRODUCT_MAP_2027_2028.md)
- [Tendencias de mercado y regulatorias 2027–2028](docs/MARKET_TRENDS_2027_2028.md)
- [Roadmap, gates de lanzamiento y validación](docs/ROADMAP_AND_GATES_2027_2028.md)

Estos documentos son estrategia y especificación. No cambian el estado operativo descrito en este README ni autorizan el uso con datos reales.

- [Conexión del portal, OIDC y runbook de release](docs/PORTAL_SETUP.md)

## Integración NODALTRA Agro

- [Contrato operativo y runbook de conexión Agro → Accountant](docs/AGRO_ACCOUNTING_INTEGRATION.md)
- [OpenAPI de la integración](specification/extensions/nodaltra-agro-accounting-integration.openapi.yaml)

## Seguimiento automático

- El Worker ejecuta `platform.dispatch_due_client_notifications` mediante un Cron Trigger cada 15 minutos.
- El motor genera alertas internas para clientes por vencimiento próximo, vencimiento alcanzado y retrasos de 1, 3 y 7 días; para el despacho genera escalamiento de vencimientos y recordatorios de revisión documental atrasada.
- Las alertas son idempotentes y visibles únicamente para su destinatario dentro del centro de alertas.
- El portal actualiza la bandeja al abrir la organización y cada minuto mientras permanece visible.
- No hay envío de correo, SMS ni WhatsApp Business. El outbox no se presenta como entrega. Consulta [docs/NOTIFICATION_ENGINE_OPERATING_MODEL.md](docs/NOTIFICATION_ENGINE_OPERATING_MODEL.md).


## Normativa fiscal mexicana

- [Paquete fiscal México 2026 y controles AGAPES](docs/MEXICO_FISCAL_BASELINE_2026.md)
- [Contrato OpenAPI del paquete fiscal México 2026](specification/extensions/mx-fiscal-2026.openapi.yaml)

La API expone el catálogo informativo mediante `GET /api/v1/fiscal/mx/2026/rule-pack` con autenticación. No activa reglas por tenant ni presenta declaraciones. Los snapshots binarios SAT/DOF/INEGI ya están archivados y sus SHA-256 se verifican en CI; la revisión jurídica independiente y la aprobación de reglas siguen pendientes.


## Normativa mexicana 2026–2027

- [Base fiscal México 2026: RFA AGAPES, CFF, RMF y CFDI](docs/MEXICO_FISCAL_BASELINE_2026.md)
- [Transición fiscal México 2027: RESICO, AGAPES, IVA 7%, plataformas y UMA](docs/MEXICO_FISCAL_BASELINE_2027.md)
- [Archivo oficial de fuentes fiscales: snapshots SHA-256, integridad y revisión profesional](docs/MEXICO_FISCAL_SOURCE_ARCHIVE.md)
- API informativa autenticada: `GET /api/v1/fiscal/mx/2026/rule-pack` y `GET /api/v1/fiscal/mx/2027/transition-pack`.

Los paquetes contienen candidatos y comparadores, no obligaciones activas. Los ocho documentos fuente están archivados con SHA-256; su revisión jurídica y aprobación profesional siguen pendientes. El endpoint no requiere membresía de organización y no consulta datos de clientes.
