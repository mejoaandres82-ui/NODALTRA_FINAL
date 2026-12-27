# Contrato unificado de trazabilidad NODALTRA

El contrato neutral de eventos vive en `packages/nodaltra-flow-contract`. El esquema JSON y los tipos deben evolucionar mediante una nueva versión mayor si se rompen campos o semántica.

## Sistemas instrumentados
- `nodaltra-core`: ledger transaccional de comandos.
- `nodaltra-agro`: lotes, trazabilidad y eventos de producción.
- `nodaltra-economic-network`: órdenes de compra, entregas, pagos y pedidos B2B.
- `accountant`: eventos de seguridad/auditoría del API contable.
- `economic-acquisition`: descubrimiento autorizado, captación, evaluación y tareas de cualificación.

## Fuente de verdad
Core + Agro + Red Económica comparten el PostgreSQL de NODALTRA Core cuando las migraciones 001–034 se despliegan. Accountant y Economic Acquisition mantienen bases separadas. Sus APIs ofrecen la misma forma de evento, pero Core no consulta remotamente esas bases hasta que existan conectores de servicio autenticados y autorizaciones configuradas.

## Privacidad
El contrato solo devuelve UUID aleatorios de referencia, sistema, familia, etapa, resultado, secuencia y fecha. Cada runtime conserva una tabla append-only que relaciona el UUID aleatorio con el registro fuente; los IDs originales nunca se devuelven ni se hashean de forma determinista. No devuelve IDs fuente, IDs de persona, RFC, email, teléfono, payloads o documentos. Cada API hace el filtro personal/organizacional en el servidor. PostgreSQL mantiene RLS donde el esquema es multi-tenant.

## Límite de identidad
Core y Accountant admiten actividad personal y ámbito de sucursal/organización bajo permiso. Economic Acquisition tiene un token de administración compartido en esta versión; por tanto, muestra actividad de workspace, no una atribución ficticia a usuarios individuales.

## Eventos verificables y cobertura
Los triggers de Core proyectan el ledger append-only, trazabilidad de lotes, eventos de embarques/pagos/pedidos B2B y cambios de estado de órdenes de compra. Otras operaciones aparecerán cuando generen un registro persistente de transición. No se completan los diagramas con nodos hipotéticos.

## Despliegue
Las migraciones de Core y Accountant se versionan en sus carpetas respectivas. Este PR no las ejecuta en las bases vivas. La aplicación a producción requiere los workflows de despliegue, backups, preflight y verificación operacional.
