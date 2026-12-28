# NODALTRA Agro OS — arquitectura técnica e integración

**Documento:** NAOS-TECH-001  
**Versión:** 1.0  
**Fecha de corte:** 28 de diciembre de 2026  
**Repositorio auditado:** mejoaandres82-ui/NODALTRA_FINAL  
**main inspeccionado:** 1330490988d6ff4aa31997e327e0c36d0dd017fd

## 1. Decisión de arquitectura

Mantener un monolito modular multiempresa. No dividir prematuramente en microservicios. La consistencia entre lotes, reservas, pedidos, envíos y recepción necesita transacciones PostgreSQL; un despliegue único con límites de dominio explícitos reduce carga operativa inicial.

## 2. Runtime existente

| Capa | Implementación en el repositorio |
|---|---|
| API/Edge | Cloudflare Worker con Hono |
| Frontend y build | Vite |
| Identidad | Supabase Auth y sesiones/JWT |
| Autorización | Membership + RBAC + scope tenant/location |
| Persistencia | Supabase PostgreSQL |
| Conexión del Worker | Cloudflare Hyperdrive |
| Migrations | Paquete nodaltra-postgres-command-ledger |
| Eventos y sincronización | Command ledger, outbox/inbox y contratos versionados existentes |
| Flujo visual | Flow Explorer y contrato de eventos |
| Asistencia | PR #91 contiene portal /campo y agente; pendiente de integración |
| Problem resolution | PR #111 contiene núcleo causal; pendiente de integración |

## 3. Módulos de código existentes en main

- API principal: apps/nodaltra-api/src/index.mjs.
- Red productiva/comercial Agro: apps/nodaltra-api/src/agro-network.mjs.
- Inteligencia económica Agro: apps/nodaltra-api/src/agro-economic-intelligence.mjs.
- Inteligencia pecuaria: apps/nodaltra-api/src/agro-livestock-intelligence.mjs.
- Red económica B2B: apps/nodaltra-api/src/economic-network.mjs.
- Modelos de negocio/perfiles: packages/nodaltra-business-models.
- Ledger, migraciones y runtime PostgreSQL: packages/nodaltra-postgres-command-ledger.
- Observabilidad de flujos: packages/nodaltra-flow-contract y apps/nodaltra-api/src/flow-observability.mjs.

La red Agro está montada bajo /api/agro/network. Sus capacidades documentadas incluyen unidades productivas, ciclos, lotes, mermas, calidad, trazabilidad, oferta, demanda, matching, reservas, pedidos y fulfillment.

## 4. Seguridad y aislamiento

- Supabase Auth autentica; la API resuelve permisos y scope desde membresías confiables.
- tenant_id y location_id se establecen desde contexto autorizado, no desde datos libres del body.
- PostgreSQL usa claves compuestas, RLS y FORCE RLS en tablas protegidas.
- La aplicación runtime debe ser NOSUPERUSER y NOBYPASSRLS y no ser propietaria de tablas protegidas.
- Funciones SECURITY DEFINER deben fijar search_path, revocar EXECUTE a roles públicos y concederse solo al rol runtime validado.
- Escrituras críticas son transaccionales e idempotentes.
- Historial de evidencia y eventos es append-only; correcciones se agregan como nuevos eventos.
- La visibilidad de inventarios, costos, contactos y demanda se controla explícitamente por tenant y publicación.
- Los agentes no reciben SQL ni facultad para ejecutar escrituras comerciales.

## 5. Integraciones de datos

SIAP, SIACON, INEGI, SNIIM y fuentes meteorológicas deben conservar proveedor, fecha de publicación, periodo observado, unidad, cobertura y método. NASA POWER, ET0 FAO-56 y MET Norway se incorporan como fuentes desacopladas cuando el pipeline y la validación estén disponibles.

Reglas:
- Precio mayorista no se presenta como precio recibido en parcela.
- Dato anual no se mezcla con observación diaria sin agregación explícita.
- ET0 no equivale a requerimiento hídrico del cultivo sin Kc y etapa fenológica.
- Dato oficial y dato privado no se mezclan sin distinguir procedencia.
- Predicción requiere histórico, validación fuera de muestra y métricas de error; si no existe, mostrar escenario o dato de referencia.

## 6. Repositorio, ramas y release gates auditados

### main

- HEAD: 1330490988d6ff4aa31997e327e0c36d0dd017fd.
- La integración Agro/B2B está en main mediante PR #110.
- Migraciones Agro 036–039 están versionadas y probadas en CI aislado.
- Documentación del repositorio indica que 036–039 todavía no se aplicaron a staging ni producción y que el Worker productivo no se desplegó con estos cambios.

### PR #111 — Problem Resolution Core

- Rama: feat/nodaltra-problem-resolution-core.
- Base: main en el SHA 1330490988d6ff4aa31997e327e0c36d0dd017fd.
- Estado observado: abierto, borrador y mergeable.
- Incluye paquete causal, API /api/problems y migración 040.
- El PR declara que 040 no se ha aplicado a staging/producción y no se desplegó Worker.
- La migración 040 debe pasar revisión y CI antes de que otra migración dependa de ella.

### PR #91 — Acompaña / experiencia de campo

- Rama: feat/nodaltra-acompana-field-guidance-main.
- Estado observado: abierto, borrador y no mergeable.
- Su base registrada es c01bbf60dff44456c80ef30a5615ac797e071546, anterior al HEAD actual de main.
- La rama contiene migraciones numeradas 034 y 035 para asistencia de campo, mientras main ya asigna esos números a unified flow observability y agro profile scope.
- No fusionar la rama tal cual ni copiar sus migraciones sin reconciliar secuencia, checksum, permisos y pruebas.
- Sus flujos y portal son una referencia útil, no una capacidad que deba declararse activa en main.

Estos estados se observaron el 28 de diciembre de 2026. Deben volver a consultarse antes de cualquier merge o despliegue.

### Integración encadenada de Acompaña + Evidence + Problem Resolution

- Rama de trabajo: `feat/nodaltra-field-evidence-integration-20261228`.
- Base: `feat/nodaltra-agro-os-foundation-20261228`, que contiene el modelo de dominio y el paquete `@nodaltra/producer-evidence`.
- Incluye el paquete y API de Problem Resolution Core (migration 040), portados sobre main actual.
- Acompaña se porta sobre el runtime actual; sus migraciones se renumeran 041–042 para no colisionar con 034–035 ya integradas.
- Producer Voice/Evidence agrega migration 043 con reportes privados de productor, consentimiento diferenciado, correo de contacto separado cuando se autoriza, control tenant/location, restricción especial de seguridad y eventos append-only. La publicación anónima y los envíos automáticos no se implementan en esta etapa.
- El portal `/campo` incorpora el reporte guiado de problemas; el panel de organización incorpora una bandeja de solicitudes y señales de campo.
- El asistente mantiene fallback determinista y permite sugerir los cinco flujos; Workers AI no se considera activo ni se habilita en esta rama.
- La revisión PostgreSQL agrega casos para privacidad por tenant, ubicación y sensibilidad de seguridad.

**Estado:** rama de integración en revisión; no fusionada a `main`, no aplicada a staging ni producción y sin despliegue del Worker. Los resultados de CI y el diff final deben revisarse antes de crear cualquier plan de release.

## 7. Secuencia de migraciones

Main contiene migraciones 001–039. PR #111 propone 040. No crear una nueva migración con un número ocupado ni modificar migraciones ya publicadas. Toda nueva migración debe ser aditiva, checksum-tracked y probar:
- Aplicación desde una base limpia.
- Reaplicación/estado idempotente donde corresponda.
- Grants del rol runtime.
- RLS y FORCE RLS.
- Aislamiento cruzado de dos tenants y locations.
- Prohibición de UPDATE/DELETE sobre historial append-only.
- Backfill y rollback/recovery cuando aplique.

No aplicar migraciones en la base Supabase conectada sin ambiente staging aislado, credenciales diferenciadas y backup/restore verificado.

## 8. Almacenamiento y costos

Cloudflare R2 permanece fuera de los requisitos activos por la restricción de costo. Los primeros contratos almacenan metadatos y referencias; documentos sensibles deben permanecer en almacenamiento administrado por el cliente o en una integración futura revisada. No colocar secretos, credenciales o documentos privados en el repositorio.

## 9. Validación técnica

Para cada PR:
1. Pruebas unitarias de paquete.
2. Tests de API.
3. Build del Worker.
4. Budget de assets.
5. Migraciones e integración PostgreSQL 16.
6. RLS/FORCE RLS y permisos con rol runtime no privilegiado.
7. Pruebas de dos tenants.
8. Idempotencia, concurrencia y eventos.
9. Pruebas de accesibilidad/flujo móvil cuando haya UI.
10. No afirmar despliegue hasta comprobar SHA activo, health/readiness, sesión real y flujo end-to-end.

## 10. Secuencia de implementación recomendada

1. Cerrar CI/revisión del contrato de Producer Evidence y sus pruebas.
2. Reconciliar PR #111 y #91 contra main actual; resolver la secuencia de migraciones antes de integrar.
3. Conectar reportes de campo a señales privadas y, con aprobación humana, a casos de resolución.
4. Completar pruebas de staging para el circuito productor-comprador Agro 036–039.
5. Validar el recorrido con productores y compradores reales en Puebla; conservar Querétaro como caso de investigación y comparación.
6. Habilitar inteligencia avanzada solo cuando los datos tengan cobertura y backtesting suficientes.

## 11. No hacer

- No desplegar producción desde una rama de trabajo.
- No aplicar migraciones desde el Worker o desde una conexión runtime.
- No convertir el agente en decisor o comprador/vendedor autónomo.
- No compartir señales privadas con compradores.
- No usar testimonios para atribuir automáticamente culpabilidad.
- No abrir Restaurant OS.
- No declarar funcional una demo estática ni datos sintéticos.
