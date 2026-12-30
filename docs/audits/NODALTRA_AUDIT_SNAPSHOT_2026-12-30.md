# NODALTRA — auditoría integral (snapshot verificable)

**Fecha de corte:** 30 de diciembre de 2026  
**Rama de auditoría:** `audit/nodaltra-audit-snapshot-20261230`  
**Base inspeccionada:** `main` en `0fc76e63f7324c4bb4f1806954c0e98bf37766e4`  
**Propósito:** diagnóstico de ingeniería de la implementación real, sus dependencias y sus brechas de lanzamiento.  
**Alcance de esta entrega:** auditoría estática del código, migraciones, PR, CI y configuración/despliegue observable en Cloudflare. No es una certificación de seguridad ni una validación con datos de productores reales.

---

## 1. Conclusión ejecutiva

NODALTRA ya contiene una base agrocomercial conectada: unidades productivas, ciclos, lotes, mermas, controles de calidad, trazabilidad, oferta y demanda B2B, matching, pedidos, fulfillment, compras, inventario, proveedores, transportistas, rutas, envíos, pagos, conciliaciones, asistencia al productor e inteligencia oficial de referencia.

**Todavía no es un sistema probado de decisión económica ni una red completa de agentes predictivos.** La aplicación captura y conecta partes importantes de la operación, pero faltan el ledger integral de costo de producción, un precio neto verificable por productor, validación de calidad dentro del matching, conversión dimensional segura, pronósticos evaluados fuera de muestra y una prueba end-to-end con organizaciones reales.

**La principal barrera de seguridad sigue siendo la cadena de PR #127–#130.** Los cambios existen y los últimos checks de sus ramas están verdes, pero no están integrados en `main`; por tanto, no se deben declarar activos los permisos por recurso, la separación maker-checker ni MFA/AAL2 del trabajo pendiente.

**El Worker de Cloudflare sí está desplegado.** La versión activa es la versión 17, al 100%, con anotación de origen GitHub Actions sobre el commit `5358cc903d9709304f863ae9f8d1519bad1d556b`. El HEAD actual de `main` es `0fc76e63...`, cuyo commit posterior es el blueprint documental #126; no se observó en ese commit posterior un cambio de código ejecutable. Por tanto, no hay evidencia aquí de desfase funcional del Worker respecto del código operativo de `main`.

**Brecha operativa demostrada:** el código intenta llamar a `env.AI`, pero ni `apps/nodaltra-api/cloudflare.config.ts` ni los bindings de la versión activa contienen un binding `AI`. El método `runFieldAgent` devuelve `fallbackFieldAssistant` cuando falta la inferencia. Acompaña está, por tanto, en modo determinista de respaldo en el Worker activo; no está ejecutando el LLM descrito en la documentación y no es un motor predictivo.

**No se modificó producción, configuración de Cloudflare, secretos, base de datos ni ramas pendientes.** Esta entrega agrega solo este informe en una rama nueva.

## 2. Evidencia y límites de la inspección

### 2.1 Evidencia revisada

- Repositorio y commits de `mejoaandres82-ui/NODALTRA_FINAL`.
- Rama `main`, PR abiertos/cerrados relevantes y sus ramas base.
- Migraciones PostgreSQL `001–043` registradas en `postgres-runtime.mjs`.
- APIs de `apps/nodaltra-api/src`, incluyendo `agro-network.mjs`, `economic-network.mjs`, `authorization.mjs`, `field-agent.mjs`, `field-assistance.mjs`, `producer-signals.mjs`, `problem-resolution.mjs`, `agro-economic-intelligence.mjs`, `agro-livestock-intelligence.mjs` y `flow-observability.mjs`.
- Migraciones de dominio: `009`, `017–023`, `027`, `034–037`, `040–043`.
- Configuración `apps/nodaltra-api/cloudflare.config.ts`, workflows de GitHub Actions y CI.
- Despliegue, versión, bindings y cron del Worker `nodaltra-api`, consultados en modo lectura.
- Documentación científica, técnica y oficial citada en la sección 11.

### 2.2 Lo que no se afirma

No se consultaron filas productivas ni se modificó la base de datos. No se ejecutaron pruebas contra productores, compradores, transportistas o sucursales reales. Tampoco se hizo un pentest dinámico, una prueba de restauración de un backup productivo ni una verificación de extremo a extremo de una operación comercial real. Las pruebas CI prueban el código en su entorno automatizado; no sustituyen esas validaciones.

El inventario es un snapshot verificable de los dominios y rutas inspeccionados, no una afirmación de que se hayan enumerado todos los componentes del repositorio, todas las ramas ni todos los endpoints de cada producto.

## 3. Estado de GitHub, CI y despliegue

### 3.1 Rama principal

| Elemento | Evidencia | Lectura |
|---|---|---|
| HEAD actual de `main` | `0fc76e63f7324c4bb4f1806954c0e98bf37766e4` | Base del snapshot. |
| Último commit | #126, blueprint de espacios de actor y autorización granular | Cambio documental sobre el diseño de seguridad. |
| Migraciones en el manifiesto de runtime | Hasta `043_producer_voice_evidence.sql` | Las migraciones de seguridad 044–047 no están en `main`. |
| CI del SHA de `main` | NODALTRA Cloudflare Edge API #885 y NODALTRA security guard #53: `success` | Última evidencia verde consultada para el SHA exacto. |
| Protección de rama | API de branch devolvió `protected:false`; consulta de rulesets devolvió lista vacía; endpoint de protección devolvió 403 | Riesgo de gobierno no cerrado. Confirmar manualmente en Settings → Branches; no afirmar que existen reglas de protección. |

### 3.2 Cadena de seguridad pendiente

| PR | Base | Contenido principal | Estado observado |
|---|---|---|---|
| [#127](https://github.com/mejoaandres82-ui/NODALTRA_FINAL/pull/127) | `main` | Permisos B2B, mínimo privilegio de operator/viewer, versión de plantillas y migración 044 | Abierta; CI más reciente consultada #887: success. |
| [#128](https://github.com/mejoaandres82-ui/NODALTRA_FINAL/pull/128) | #127 | Asignaciones de lectura por recurso, RLS/FORCE RLS, auditoría append-only, migración 045 | Abierta; CI más reciente consultada #900: success. |
| [#129](https://github.com/mejoaandres82-ui/NODALTRA_FINAL/pull/129) | #128 | Maker-checker para compras, trigger PostgreSQL, auditoría ampliada, migración 046 y gate AAL2 controlado | Abierta; CI más reciente consultada #901: success. |
| [#130](https://github.com/mejoaandres82-ui/NODALTRA_FINAL/pull/130) | #129 | TOTP end-to-end, MFA/AAL2 para operaciones sensibles, matriz de roles, migración 047 | Abierta; CI más reciente consultada #916: success. |

Los PR están apilados en orden **#127 → #128 → #129 → #130**. No se deben fusionar fuera de orden ni tratar las funciones descritas en ellos como disponibles en `main`. En el último run #916, el job de verificación terminó en éxito; los jobs de backup PostgreSQL y deploy productivo quedaron omitidos. Los runs anteriores de algunas ramas tuvieron fallos/cancelaciones, pero los últimos HEADs inspeccionados terminaron correctamente.

**Consecuencia:** hasta integrar y validar la cadena completa, no habilitar espacios externos para proveedores/transportistas ni declarar aislamiento por trabajador terminado. El PR #128 declara expresamente que la asignación actual es de lectura; asignar un recurso no debe conceder capacidad de escritura o aprobación.

### 3.3 Worker observado en Cloudflare

| Propiedad | Evidencia |
|---|---|
| Worker | `nodaltra-api` |
| Hostname workers.dev | `nodaltra-api.nodaltra-mx.workers.dev` |
| Despliegue activo | Versión 17, 100% |
| Commit anotado en Cloudflare | `5358cc903d9709304f863ae9f8d1519bad1d556b` |
| Fecha de despliegue | 30-12-2026 07:14 UTC |
| Binding de IA | No aparece `AI` |
| Límite de Acompaña | Sí existe `AI_AGENT_LIMITER`; esto no equivale a un binding de inferencia |
| Cron activo | `* * * * *` |
| R2 | No aparece como binding del Worker inspeccionado |

El commit anotado por Cloudflare es el padre inmediato del HEAD documental actual de `main`. El commit #126 posterior documenta el modelo de espacios y permisos; la evidencia revisada no muestra código funcional posterior a ese despliegue en el HEAD actual.

#### Hallazgo de configuración

- `apps/nodaltra-api/cloudflare.config.ts` declara Assets, Hyperdrive, Supabase URL/clave publicable y rate limiters, pero no `bindings.ai()`.
- La metadata de la versión activa tampoco contiene binding `AI`.
- `index.mjs` pasa `env.AI` a `runFieldAgent`.
- `runFieldAgent` retorna el fallback determinista cuando `ai` no existe.
- El export del Worker inspeccionado implementa `fetch`, no un handler `scheduled`; aun así Cloudflare tiene un cron cada minuto y el cron no aparece en `cloudflare.config.ts`.

**Corrección requerida antes de anunciar agentes activos:** decidir explícitamente si Acompaña operará con fallback determinista o con Workers AI dentro de un presupuesto verificado. No habilitar un binding o una cuota que pueda cambiar el coste de la cuenta sin comprobar el plan y el límite de gasto. Resolver también el cron huérfano: implementar y probar un handler programado o retirar la programación en una ventana autorizada.

## 4. Inventario de capacidades por dominio

| Dominio | Implementado en el código inspeccionado | Parcial / brecha principal | Estado de aceptación |
|---|---|---|---|
| Identidad y organización | Membresías, roles, tenant/location scope, sesiones, invitaciones, recuperación de contraseña | Asignación por recurso, MFA/AAL2 y maker-checker siguen en PR | No listo para segregación fina por trabajador |
| Productor agrícola | Unidad productiva, ciclo, lote, mermas, control de calidad, trazabilidad, oferta | Faltan bitácoras agronómicas transaccionales completas y costeo por ciclo/lote | Parcial |
| Productor pecuario | Hatos/lotes, animales, salud, alimentación, peso, reproducción y movimientos | No está demostrada la conexión completa entre producción obtenida, lote comercial, mermas y liquidación | Parcial |
| Comprador | Demanda por producto/categoría, volumen, unidad, precio objetivo, geografía, ventana y requisitos de calidad | Demanda declarada no equivale a compra; los requisitos de calidad no participan en el score actual | Parcial |
| Proveedor | Cuentas de proveedor, artículos, unidad de compra, factor de conversión, precio, moneda, MOQ y lead time | Es un registro/proceso interno; no es un portal externo de proveedor con aislamiento propio | Parcial |
| Compras e inventario | Órdenes de compra, recepción de bienes, artículos, saldos y movimientos | Aprobación segura depende de #129; no inferir que el estado de pago confirma una transferencia bancaria | Parcial |
| Transporte/logística | Transportistas, rutas/paradas, envíos, tiempos, estados e incidencias/eventos | El carrier es un registro de la organización; portal externo y permisos por envío dependen de #128 | Parcial |
| Comercialización B2B | Ofertas, demanda, matching, pedidos y eventos de pedido | Matching no verifica calidad solicitada y no normaliza unidades; faltan precios netos realizados completos | Parcial |
| Finanzas operativas | Pagos registrados, estados, conciliaciones, eventos y vínculos a pedidos/envíos | Registro/conciliación no equivale a ejecutar ni verificar el movimiento de dinero | Parcial |
| Inteligencia económica | Indicadores y precios de referencia oficiales con fuente/periodo/unidad; pipeline pecuario SIAP | No hay recomendación de precio neto ni forecasting validado | Referencias disponibles, decisión económica ausente |
| Asistencia | Acompaña, flujo de ayuda, solicitudes y reportes del productor | Worker activo carece del binding AI; fallback determinista; sin red de agentes especialistas | Parcial |
| Resolución de problemas | Casos, observaciones, intervenciones, tareas y evaluación de evolución | Una asociación temporal no demuestra causalidad del efecto de una intervención | Parcial |
| Observabilidad de flujos | Eventos por sistema/flujo/etapa/resultado, secuencia y outbox/inbox | Falta validar reconstrucción end-to-end y conciliación con eventos de todas las áreas | Parcial |

## 5. Pathways de negocio derivados del código

Los siguientes pathways describen rutas existentes o propuestas de conexión. “Existe” significa que se encontró código/ruta/esquema; no significa que se haya completado una transacción real con usuarios.

### 5.1 Productor agrícola: de ciclo a cobro

1. Alta de la unidad productiva y su localización.
2. Alta de ciclo con cultivo/producto, variedad, periodo, superficie y volumen planeado.
3. Registro de lote con producto, cantidad producida/disponible, unidad, fechas, ubicación y atributos.
4. Registro de merma con cantidad/unidad, valor estimado, causa, acción, fecha y evidencia.
5. Inspección de calidad y evidencia.
6. Eventos de trazabilidad: cosecha, transformación, empaque, almacenamiento, temperatura, traslado, recepción o retiro.
7. Oferta vinculada al lote, validando que no exceda disponibilidad comprometida.
8. Demanda compatible → match sugerido → pedido.
9. Fulfillment, despacho, envío, entrega/recepción y conciliación.
10. Registro de pago y liquidación real; comparación entre lo ofrecido, pactado, entregado, aceptado y cobrado.

**Brecha de pathway:** el ciclo no está conectado por un ledger completo de semilla, fertilizante, aplicación, riego, mano de obra, maquinaria, energía, agua, suelo y cosecha. Sin ese costo por ciclo/lote, el sistema no puede determinar un precio mínimo económico defendible.

### 5.2 Productor pecuario

1. Unidad productiva y ciclo/sistema.
2. Hato/lote y animales identificados o agrupados.
3. Eventos sanitarios y tratamientos con diagnóstico, producto, ingrediente, dosis, veterinario, retiro y evidencia.
4. Alimentación con ración, cantidad, costo y moneda.
5. Pesajes con método, peso, condición y fecha.
6. Reproducción, nacimientos y movimientos.
7. Resultado productivo por especie/producto: carne, leche, huevo u otro.
8. Clasificación comercial, lotes, disponibilidad, oferta, entrega y liquidación.

**Brecha de pathway:** se verificaron estructuras para sanidad, alimento, peso, reproducción y movimientos; no se verificó un registro completo de producción obtenida por producto (por ejemplo litros/día, postura, ganancia diaria, conversión alimenticia o rendimiento en canal) conectado a un lote y al cobro. No reutilizar el formulario agrícola para cubrir esto.

### 5.3 Comprador y comercializador

1. Declarar producto/categoría/código, cantidad, unidad, destino, ventana, moneda, precio objetivo y calidad requerida.
2. Buscar ofertas publicadas y disponibles.
3. Generar matches sugeridos y revisar precio/cantidad/destino.
4. Aceptar o rechazar la propuesta comercial y emitir pedido.
5. Coordinar despacho, recepción, rechazo parcial, devolución o reclamación.
6. Conciliar la cantidad pactada, despachada, recibida y aceptada; registrar pago efectivo.

**Brecha:** la demanda tiene requisitos de calidad, pero el score revisado no los evalúa. Un match no equivale a cumplimiento técnico del lote.

### 5.4 Proveedor y abastecimiento

1. Alta de cuenta del proveedor y sus artículos.
2. Definir unidad de compra, factor de conversión a unidad de inventario, precio, moneda, mínimo y tiempo de entrega.
3. Crear y tramitar orden de compra.
4. Aprobar conforme a separación maker-checker.
5. Recibir cantidad real, registrar diferencias e incidencia.
6. Actualizar saldo/movimiento de inventario.
7. Registrar el pago y conciliarlo.

**Brecha:** la asignación de aprobadores y el bloqueo de autoaprobación están en PR #129, no en `main`.

### 5.5 Transporte, entrega y trazabilidad

1. Asociar transportista, vehículo/capacidad, ruta y paradas.
2. Crear envío desde origen hasta destino.
3. Registrar carga, salida, tránsito, incidencia, temperatura cuando aplique, llegada y comprobante de recepción.
4. Conciliar lo despachado, recibido, rechazado, devuelto y aceptado.
5. Reflejar el resultado en el pedido, inventario, pago y trazabilidad del lote.

**Brecha:** los recursos y tablas existen, pero la autorización por envío para cada trabajador depende de PR #128; no existe evidencia de portal autónomo y aislado del transportista.

## 6. Hallazgos técnicos concretos

### P0 — Seguridad de roles y aprobación todavía no integrada

**Evidencia:** `main` contiene el modelo RBAC con alcance tenant/location, pero la secuencia #127–#130 que retira permisos transversales, asigna recursos, aplica maker-checker, registra auditoría ampliada y refuerza MFA está abierta. Las migraciones 044–047 no están en el manifiesto de runtime de `main`.

**Impacto:** no declarar aislamiento por trabajador, doble control de compra o MFA de acciones sensibles como terminado. La existencia de una pestaña distinta por actor no prueba autorización en API/SQL.

**Acción:** revisión y fusión controlada de la cadena en orden, después de verificar diff completo, CI, migraciones en PostgreSQL de prueba y compatibilidad con los roles existentes. Nunca saltar la base de una PR apilada.

### P1 — Matching agrocomercial no aplica calidad

**Evidencia en código:** `scoreAgroOffer` compara categoría/código o nombre del producto, unidad y moneda; pondera región, precio objetivo, cantidad y ventana de entrega. No consulta `quality_requirements`, grado de calidad, certificaciones ni la clasificación detallada del lote. La respuesta del match expone `qualityStatus`, pero exponer ese campo no equivale a validarlo.

**Impacto:** una oferta puede ser elegible y recibir puntuación aunque no se haya demostrado que satisface la tolerancia o grado solicitado por el comprador.

**Acción:** versionar un contrato de especificación de calidad por familia de producto (parámetro, método, unidad, tolerancia, rango, muestreo, fecha, emisor y evidencia). El motor debe producir estados `compatible`, `incompatible` o `insufficient_evidence`; el último no debe convertirse en compatible por defecto. Agregar pruebas para incumplimiento, dato faltante, certificado vencido y lote con inspección vigente.

### P1 — No existe aún un motor integral de costo/precio neto

**Evidencia:** existen precios de referencia de mercado, precio objetivo del comprador, precio de oferta, compras de proveedor, recepción, movimientos, pagos y costos de alimentación pecuaria. No se encontró un ledger por parcela/ciclo/lote/animal que reúna todos los costos de producción, cosecha, acondicionamiento, empaque, almacenamiento, comisión, logística, costo financiero y resultado neto cobrado por productor.

**Impacto:** no es defendible recomendar precio mínimo o “mejor comprador” sólo por comparar precios publicados.

**Acción:** implementar ledger económico específico por actividad, asignación de costos y cierre de liquidación antes de construir un agente que recomiende precios.

### P1 — Acompaña no usa un LLM en el Worker activo

**Evidencia:** ausencia del binding `AI` en configuración del Worker y versión activa; `runFieldAgent` devuelve el fallback si no recibe `ai`.

**Impacto:** la interfaz puede parecer una experiencia de agente, pero el Worker activo opera en modo determinista de respaldo. Las herramientas de referencia no son invocadas por un LLM en esa ejecución.

**Acción:** mantener claramente etiquetado el modo fallback hasta verificar plan/cupo y añadir el binding mediante un cambio revisado. El binding no debe activarse automáticamente en producción ni convertir el cupo gratuito compartido en una promesa de coste cero permanente.

### P1 — No hay pronóstico de precios ni recomendación de venta validada

**Evidencia:** `agro-economic-intelligence.mjs` consulta y prepara observaciones/indicadores de mercado; `agro-livestock-intelligence.mjs` expone referencias pecuarias. No se encontró una salida estructurada de pronóstico con horizonte, backtest, error, intervalo ni recomendación de precio neto.

**Impacto:** una serie de referencia no es un pronóstico; una cotización mayorista no es el precio recibido por el productor.

**Acción:** construir primero dataset transaccional propio, normalización y validación temporal. No publicar una recomendación puntual sin muestra comparable y evaluación fuera de muestra.

### P2 — Registro agrícola incompleto para atribución de mermas y costo

**Evidencia:** unidad, ciclo, lote, merma, calidad y trazabilidad están modelados; no se encontró un set equivalente de eventos agronómicos de suelo, preparación, semilla, riego, fertilización/aplicación, monitoreo de plagas, mano de obra y consumo de maquinaria vinculado al ciclo/lote.

**Impacto:** no es posible explicar qué manejo o condición generó costo, rendimiento o pérdida a nivel de lote.

**Acción:** diseñar eventos de campo específicos; captura mínima por práctica, unidad, dosis/cantidad, superficie o lote tratado, fecha/hora, aplicador, método, proveedor, costo, evidencia y periodo de reingreso/restricción cuando aplique. No inventar valores predeterminados para eventos que el productor no confirmó.

### P2 — Unidades compatibles aún no normalizadas

**Evidencia:** el matching exige igualdad exacta de `quantity_unit` y moneda. Esta regla impide comparar una tonelada con mil kilogramos aunque la conversión esté definida; es conservadora y evita una comparación aritméticamente falsa, pero limita la comercialización.

**Acción:** diccionario de unidades UCUM/UNECE o catálogo propio con código estable, dimensión, factor y unidad base por producto/presentación. No convertir caja/saco/costal a kg sin peso neto medido y evidencia. Comparar sólo tras normalizar base comercial y precisión.

### P2 — Cron desplegado sin handler programado visible

**Evidencia:** Cloudflare mantiene cron `* * * * *`; el source exportado en el commit del despliegue sólo declara `fetch`, sin handler `scheduled`; `cloudflare.config.ts` no declara ese cron.

**Impacto:** configuración de infraestructura sin propósito de negocio verificable; posible invocación sin trabajo útil y divergencia entre infraestructura y repositorio.

**Acción:** comprobar telemetría/errores y propósito. Implementar tarea idempotente con pruebas y configuración versionada, o retirar el cron sólo en cambio autorizado.

### P2 — Deriva documental

- `NODALTRA_EXECUTION_GAP_ANALYSIS.md` todavía describe el antiguo contexto de Koffein, PR/commit y migraciones anteriores.
- `NODALTRA_AGRO_OS_DOMAIN_MODEL.md` y `NODALTRA_AGENT_ARCHITECTURE.md` mantienen afirmaciones de integración pendiente que ya no corresponden al código actual.
- `NODALTRA_AGENT_ARCHITECTURE.md` afirma que la configuración expone el binding `AI`, pero la configuración actual y la versión activa no lo incluyen.
- El registro de gaps es más prudente sobre predicción y validación end-to-end, pero debe sincronizarse con las integraciones #119 y #123–#126.

**Acción:** los documentos deben separar: desplegado, en main, sólo en PR, y planificado. No dar por completado un requisito por aparecer en una especificación.

## 7. Diccionario de captura por dominio: campos y controles que sí hacen falta

Esta sección establece el contrato de captura recomendado; no afirma que todos estos campos estén implementados.

### 7.1 Agricultura

| Registro | Campos de dominio obligatorios | Control y evidencia |
|---|---|---|
| Parcela/unidad | tenant, location, código interno, localidad/municipio/estado, polígono o coordenada, área medida y unidad, método/fecha de levantamiento | Geometría válida, área derivada de geometría o método identificado, responsable y evidencia |
| Ciclo | cultivo/código, variedad/cultivar, modalidad, parcela, superficie establecida, fecha de siembra, ciclo/temporada, objetivo productivo | Catálogo SIAP compatible, superficie ≤ superficie disponible, fechas coherentes |
| Insumo/aplicación | insumo/código/lote de proveedor, ingrediente, dosis y unidad, superficie/lote tratado, fecha/hora, método, aplicador, costo y moneda | Producto y unidad validados, intervalo de seguridad/reingreso cuando corresponda, evidencia del envase o factura |
| Riego | fuente de agua, método, fecha, volumen o lámina, duración, parcela, costo/energía | Unidad dimensional válida; no inferir volumen a partir de duración sin caudal |
| Observación de campo | variable medida, valor, unidad, método, ubicación, fecha/hora, etapa fenológica, observador, foto/muestra | Rangos válidos y procedencia; separar observación de diagnóstico |
| Cosecha | fecha, lote, cantidad cosechada, unidad, superficie cosechada, método, cuadrilla/maquinaria, costo | Conciliar producción total y cantidad por calidad/destino |
| Merma | etapa, causa codificada, cantidad/unidad, base (cosecha/almacenamiento/transporte), fecha, responsable, evidencia, valor estimado | Evitar doble conteo entre etapas; separar merma observada de estimada |

### 7.2 Ganadería y producción pecuaria

| Registro | Campos de dominio obligatorios | Control y evidencia |
|---|---|---|
| Hato/lote | especie, sistema, categoría, unidad/sitio, cabezas iniciales y fecha | Conciliar altas, bajas, nacimientos y movimientos |
| Animal/grupo | identificación oficial si procede, especie, raza, sexo, fecha nacimiento/estimada, peso y método, estado | Identificador único o regla explícita de agrupación; no usar edad estimada como fecha exacta |
| Salud/tratamiento | evento, diagnóstico, responsable/veterinario, medicamento, principio activo, dosis/unidad, vía, fechas, retiro, evidencia | Validar dosis/unidad/tiempo de retiro y permisos del personal |
| Alimentación | ingrediente/ración, lote, cantidad/unidad, periodo, costo/moneda, proveedor | Conversión entre compra y consumo; consumo medido vs estimado |
| Producción | producto (leche/carne/huevo/etc.), cantidad/unidad, periodo, lote/animal, método y calidad | Unidad específica por producto; conciliar inventario comercial y descartes |
| Reproducción/mortalidad | servicio/inseminación, diagnóstico, parto/nacimiento, bajas, causa y fecha | Evento, responsable y evidencia; no extrapolar conteos no registrados |

### 7.3 Comprador, proveedor y logística

| Actor/registro | Campos de dominio obligatorios | Control |
|---|---|---|
| Demanda | producto/código/variedad, calidad versionada, presentación, volumen mínimo/máximo, unidad, frecuencia, destino, ventana, precio objetivo y tipo de precio, moneda y condiciones de pago/entrega | Distinguir demanda declarada, orden emitida y compra pagada |
| Oferta | lote, vendedor, cantidad libre/comprometida, unidad, presentación/calidad, precio y base, origen, fecha de disponibilidad, caducidad, condiciones logísticas | Bloqueo de disponibilidad y expiración; no publicar sin autorización humana |
| Proveedor/insumo | artículo y catálogo, unidad compra e inventario, factor de conversión, moneda, precio, MOQ, lead time, lote y evidencia | No convertir sin factor medido/validado; histórico de cotizaciones |
| Envío | pedido, lote(s), cantidad cargada, vehículo y capacidad, operador asignado, origen/destino, ruta, salida/ETA/arribo reales, temperatura cuando aplique | Custodia por actor; prueba de carga y entrega; incidencias y rechazo parcial |
| Liquidación | unidades aceptadas, precio pactado, descuentos/deducciones, flete, comisión, impuestos aplicables, pagos parciales, fecha y evidencia bancaria/documental | Diferenciar facturado, pagado, liquidado y neto recibido |

## 8. Motor económico: especificación de ingeniería

### 8.1 Separar cinco fuentes de verdad

1. **Costo de producción:** costos asignados al ciclo/parcela/lote/animal.
2. **Precio observado:** referencia de una fuente externa, con fuente, fecha, mercado, calidad y unidad.
3. **Precio comercial:** solicitud, cotización, oferta, contraoferta y precio pactado.
4. **Ejecución logística/comercial:** cantidad despachada, recibida, rechazada y aceptada; costo real de cada etapa.
5. **Cobro/liquidación:** dinero efectivamente recibido, deducciones y neto del productor.

No sobrescribir una etapa con otra. Cada una debe tener un ID de evento, autor, fecha, evidencia, moneda y base de cantidad.

### 8.2 Fórmulas mínimas

Sea:

- (C_v): insumos, alimento, agua/energía variable, mano de obra contratada, cosecha, empaque y otros costos variables.
- (C_o): mano de obra propia/familiar valorizada y costo de oportunidad de tierra/recursos cuando se decida calcular costo económico completo.
- (C_f): depreciación/servicio de maquinaria e infraestructura y gastos fijos asignados mediante una regla documentada.
- (C_p): almacenamiento, acondicionamiento, mermas poscosecha, logística a destino, comisión y costo financiero atribuible.
- (Q_s): unidades comercializables aceptadas o disponibles después de mermas medidas.

Costo económico unitario:

[
C_{unit} = \frac{C_v + C_o + C_f + C_p}{Q_s}
]

Esta ecuación sólo es válida cuando todos los importes comparten moneda y periodo, los costos están asignados sin duplicidad y (Q_s) utiliza una unidad comercial compatible. Para un costo de caja, reportar por separado mano de obra propia, activos propios y costo de oportunidad; no mezclarlos silenciosamente.

Neto cobrado por productor:

[
N_{productor} = Cobros\ efectivos - Deducciones - Gastos\ a\ cargo\ del\ vendedor
]

Precio neto unitario recibido:

[
P_{neto} = \frac{N_{productor}}{Q_{aceptada}}
]

El precio mínimo debe derivarse del costo unitario, margen objetivo y base comercial. El precio de destino debe añadir los costos reales de llevar la mercancía a ese destino. No inferir margen sólo a partir del precio de mayoreo.

### 8.3 Contrato de observación de precio

Campos mínimos:

- `commodity_code`, especie/cultivo, variedad/raza, presentación y especificación de calidad versionada.
- `price_type`: origen/finca, cotizado, transaccionado, mayoreo, menudeo, entregado, pactado, facturado o neto liquidado.
- `price_value`, moneda, unidad y base (por kg neto, tonelada métrica, caja con peso neto explícito, cabeza, litro, docena, etc.).
- mercado, municipio/estado, origen, destino, fecha observada, fecha publicada y vigencia.
- volumen asociado, condiciones de entrega/pago, fuente primaria y URL/folio.
- método de captura, precisión, transformaciones, checksum/raw record, confiabilidad y fecha de importación.

Las observaciones SIAP/SIACON/SNIIM/INPC/INPP son fuentes con propósitos y bases distintas. Las referencias mayoristas no se deben etiquetar como “precio pagado al productor”. La normalización no debe borrar el valor original.

### 8.4 Reglas de recomendación y abstención

La salida debe contener: decisión, intervalo y unidad, mercado/destino, horizonte, ingreso bruto, neto estimado, costos incluidos/excluidos, escenarios conservador/central/favorable, riesgos, datos fuente, fecha de corte, método, error histórico por horizonte, incertidumbre y faltantes.

Abstenerse de recomendar un precio específico cuando:

- no hay suficiente transacción local comparable;
- calidad, unidad, presentación, moneda o base no son equivalentes;
- no se conoce el costo de entrega o la deducción relevante;
- la fuente está fuera de vigencia o sin procedencia;
- el volumen real disponible no está conciliado;
- el intervalo de incertidumbre no permite distinguir alternativas.

## 9. Forecasting: ruta de implementación

1. Construir observaciones transaccionales por producto/calidad/municipio/mercado, separando precios de referencia y netos cobrados.
2. Crear baseline naive y seasonal-naive antes de modelos complejos.
3. Probar ETS/ARIMA y combinaciones; añadir variables exógenas sólo cuando haya suficiente cobertura y timestamp compatible.
4. Evaluar con rolling-origin / backtesting temporal, no partición aleatoria. Mantener horizonte por producto y geografía.
5. Medir MAE, RMSE, MASE/WAPE y cobertura de intervalos; comparar siempre con baseline.
6. Registrar modelo, versión de datos, variables, entrenamiento, ventana de evaluación, error por horizonte y drift.
7. Publicar sólo intervalos calibrados. Un agente no puede convertir un pronóstico en una certeza de mercado ni en una instrucción de venta.

El paper de Xu (2020) estudia precios diarios de efectivo del maíz en siete estados de EE. UU.; es evidencia de que incorporar precios locales puede ayudar en ese contexto, no prueba directa de desempeño en México ni de otros productos. La evaluación mexicana debe hacerse con precios/ventas propios y out-of-sample.

## 10. Arquitectura de agentes: especialización sin duplicar lógica

El primer nivel no debe ser una colección de LLM que calculan por su cuenta. Debe ser una capa de servicios deterministas y agentes de lectura/explicación.

| Agente / servicio | Propósito | Datos autorizados | Salida y límite |
|---|---|---|---|
| Acompaña (interfaz) | Explicar, capturar contexto y orientar al flujo correcto | Datos de la organización y referencias permitidas | No confirma compras, pagos, precios ni compromisos |
| Producción agrícola | Resumir ciclo, prácticas, riesgos y observaciones | Parcela, ciclo, clima y registros de campo | No diagnostica con certeza ni inventa aplicaciones |
| Producción pecuaria | Analizar peso, alimentación, salud y producción por especie | Hato/animal, salud, alimento, producción y movimientos | No sustituye al veterinario ni autoriza tratamiento |
| Inventario/disponibilidad | Conciliar producido, libre, comprometido, despachado y aceptado | Lotes, movimientos, pedidos, fulfillment | Reserva/publicación sólo con aprobación y transacción |
| Calidad/trazabilidad | Determinar evidencia suficiente y conformidad | Especificación, muestreo, control de calidad, eventos de custodia | Nunca marca conforme sin evidencia válida |
| Costos | Calcular costo de caja y costo económico | Ledger por actividad, asignaciones y volumen comercializable | Motor determinista; no delegar aritmética al LLM |
| Inteligencia de precios | Normalizar referencias y ventas comparables | SIAP, SIACON, SNIIM y transacciones propias | Pronóstico separado de observación y recomendación |
| Comercialización | Comparar alternativas por neto, riesgo y cumplimiento | Costo, calidad, oferta, demanda, logística, pago | Sugiere; no publica ni negocia en nombre del usuario |
| Proveedores | Comparar costo total puesto en unidad productiva | Cotizaciones, MOQ, lead time, calidad e incidencias | No emite orden sin autorización |
| Logística | Estimar costo/tiempo y monitorizar entrega | Capacidad, rutas, distancias, tarifas, tiempos e incidencias | No modifica rutas ni compromete transporte sin permiso |
| Riesgo climático | Convertir pronóstico/clima histórico en indicadores | Coordenadas/área con consentimiento, ET0/ETc, lluvia y ciclo | Muestra resolución e incertidumbre espacial |
| Coordinador | Elegir el servicio correcto y ensamblar evidencia | Contratos estructurados con scope validado | No tiene permiso implícito para escribir ni elevar privilegios |

**Regla de ejecución:** el API valida identidad, tenant, sucursal, permiso, estado e idempotencia antes de que un agente lea. Un modelo no recibe SQL ni credenciales. Los cálculos económicos, conversiones, asignación de costos, score de calidad y reserva de inventario son funciones deterministas testeadas. Las operaciones con efectos externos requieren aprobación humana.

## 11. Fundamento técnico y científico verificado

| Fuente | Método/resultado pertinente | Aplicación concreta | Límite |
|---|---|---|---|
| OMG, BPMN 2.0.2 (2014), [especificación oficial](https://www.omg.org/spec/BPMN/2.0.2/) | Notación de procesos entendible por negocio y precisa para implementación | Modelar lanes por actor, eventos, gateways, excepciones y cierre de cada pathway | El diagrama no demuestra que el flujo está implementado |
| IEC 60812:2018, [FMEA/FMECA](https://webstore.iec.ch/en/publication/26359) | Identifica modos de falla, causas, efectos y priorización | FMEA por captura de cosecha, matching, reserva, despacho, liquidación, permisos y sincronización | Adaptar criterios a impacto económico y riesgo operativo local |
| ISO 22005:2007, revisión confirmada en 2022, [ISO](https://www.iso.org/standard/36297.html) | Principios y requisitos básicos de trazabilidad en la cadena feed/food | Lotes, transformación, transferencia, custodia, retiro y objetivos de trazabilidad | Norma de principios/requisitos; no es por sí misma un esquema de eventos implementable |
| GS1 EPCIS 2.0.1 (01-07-2025), [registro oficial](https://ref.gs1.org/standards/epcis/) | Intercambio interoperable de eventos de visibilidad entre empresas | Mapear qué, cuándo, dónde, por qué y cómo de los eventos de lote y cadena | Implementar sólo campos y vocabularios pertinentes, sin convertir todos los datos internos a EPCIS |
| FAO (1998), Allen, Pereira, Raes y Smith, *Crop Evapotranspiration*, FAO Irrigation and Drainage Paper 56, [cap. 5](https://www.fao.org/4/X0490E/x0490e0a.htm) | (ET_c = K_c \times ET_0); ET0 por FAO Penman–Monteith y Kc por cultivo/etapa | Motor hídrico por parcela/ciclo; separar ET0 medida/modelada de coeficiente usado | Requiere datos meteorológicos y fenología; Kc no debe asumirse universal |
| NASA POWER, [Daily API](https://power.larc.nasa.gov/docs/services/api/temporal/daily/) | Series diarias solar/meteorológicas en resolución espacial original | Cache meteorológico por celda y fecha, variables con metadatos | Meteorología aprox. 0.5 × 0.625 grados; no equivale a medición dentro de una parcela |
| MET Norway, [Locationforecast 2.0](https://api.met.no/weatherapi/locationforecast/2.0/documentation) | Pronóstico mundial hasta nueve días; fuera de región nórdica se actualiza cada seis horas | Ventana de cosecha, tránsito y riesgo meteorológico corto | No es histórico observado; respetar User-Agent y frecuencia permitida |
| FAO Statistics Division (2013), *Cost of production for agricultural products: basic concepts*, [manual borrador](https://www.fao.org/fileadmin/templates/ess/documents/meetings_and_workshops/GS_SAC_2013/Improving_methods_for_estimating_CoP/Draft_Manual_on_CoP.pdf) | Costo económico incluye oportunidad, trabajo no remunerado y servicios de capital/depreciación | Distinguir costo de caja y costo económico por ciclo | Es un borrador metodológico, no un estándar contable mexicano |
| Xu, X. (2020), “Corn Cash Price Forecasting”, *American Journal of Agricultural Economics*, 102(4), 1297–1320, [DOI: 10.1002/ajae.12041](https://doi.org/10.1002/ajae.12041) | Evalúa 30 modelos y 10 combinaciones en siete estados/horizontes; precios locales pueden mejorar ciertos horizontes | Justifica probar variables locales y comparar pronósticos combinados | Estudio de maíz en EE. UU.; no extrapolar el resultado sin backtesting mexicano |
| Tashman, L. J. (2000), “Out-of-sample tests of forecasting accuracy”, *International Journal of Forecasting*, 16(4), 437–450, [DOI: 10.1016/S0169-2070(00)00065-0](https://doi.org/10.1016/S0169-2070(00)00065-0) | Revisa diseño de pruebas fuera de muestra, rolling/fixed origins y periodos de prueba | Protocolo de backtesting por producto, región y horizonte | Exige series consistentes y períodos de evaluación suficientes |
| NIST SP 800-162 (2019), [DOI: 10.6028/NIST.SP.800-162](https://doi.org/10.6028/NIST.SP.800-162) | ABAC evalúa atributos del sujeto, objeto, operación y contexto | Combinar rol, tenant, sucursal, recurso asignado, estado y riesgo | Debe aplicarse en API y base, no sólo en UI |
| OWASP, [Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) | Mínimo privilegio, deny-by-default y verificar permisos en cada petición | Revisar rutas, workers, APIs y consultas SQL | Guía de controles; no reemplaza pruebas específicas |
| SIAP, [datos abiertos agrícolas](https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php) | Cierre municipal agrícola 2025 y diccionario de datos disponibles, actualización publicada 12-08-2026 | Baselines municipales de superficie, producción, rendimiento y valor | Datos agregados anuales; no sustituyen el rendimiento de una parcela |
| GS1 y normas de trazabilidad arriba | Identificador de lote y eventos interoperables | Conectar operaciones entre productor, comprador, transportista y almacén | Acordar identificadores de contraparte antes de habilitar portales cross-tenant |

## 12. Plan de implementación ordenado

### Fase 1 — Seguridad y gobernanza

1. Revisar y mantener la cadena #127 → #130 como única secuencia de autorización granular.
2. Verificar cada migración 044–047 y su reversibilidad/compatibilidad en PostgreSQL de CI/staging antes de producción.
3. Hacer pruebas negativas multi-tenant y multi-location: lectura, escritura, asignación, revocación, expiración y acceso a recursos de otra organización.
4. Verificar maker-checker ante autoaprobación, aprobador no asignado, sesión sin AAL2 y modificación de evidencia.
5. Confirmar protección de `main` en Settings; no usar el estado `protected:false` como si fuese una regla aceptada.
6. Mantener portales de proveedor/carrier bloqueados hasta disponer de identidad bilateral y autorización cross-tenant probada.

### Fase 2 — Contratos de datos y matching

1. Crear catálogo taxonómico de producto/variedad/categoría pecuaria.
2. Crear registro de presentaciones y unidad comercial canónica.
3. Crear especificación de calidad versionada por producto.
4. Cambiar el matching para aplicar filtros duros antes del score: producto inequívoco, unidad normalizada, calidad válida, origen/destino, disponibilidad y ventana.
5. Agregar pruebas de equivalencia, incompatibilidad y falta de evidencia. No puntuar una condición obligatoria que no esté verificada.

### Fase 3 — Registro productivo y costo

1. Agregar eventos agrícolas de suelo, preparación, siembra, insumos, riego, manejo, monitoreo, cosecha y poscosecha.
2. Completar eventos pecuarios de producción por especie/producto, consumo, conversión, bajas, descartes y salida comercial.
3. Crear ledger de costo inmutable con distribución a ciclo/lote/animal y reglas de asignación versionadas.
4. Conciliar costos y cantidad comercializable después de pérdidas.
5. Cerrar la operación con liquidación y neto recibido, manteniendo por separado el costo de caja y costo económico.

### Fase 4 — Inteligencia económica

1. Ingerir observaciones oficiales con checksum, metadatos, frecuencia, unidad, geografía y validación.
2. Separar referencia de mercado, cotización propia, precio pactado, facturado y cobrado.
3. Implementar comparabilidad estricta y normalización auditable.
4. Generar intervalos/escenarios con abstención por falta de datos.
5. Habilitar forecasting sólo cuando exista backtesting suficiente y superioridad frente a baseline.

### Fase 5 — Agentes y asistencia

1. Mantener Acompaña en fallback explícito hasta verificar la disponibilidad y el gasto permitido de Workers AI.
2. Definir agentes especialistas como wrappers de servicios deterministas, no como sistemas paralelos de datos.
3. Aplicar tool allowlist por rol/tenant/recurso y autorización en cada herramienta.
4. Prohibir publicación de oferta, reserva, aceptación contractual, aprobación, orden, pago o cambio de estado financiero sin acción autorizada y auditoría.

### Fase 6 — Validación end-to-end y lanzamiento

1. Ejecutar con dos tenants, dos ubicaciones y usuarios con perfiles diferentes.
2. Recorrer una operación agrícola y una pecuaria de captura a liquidación, con escenarios de rechazo y devolución.
3. Probar aislamiento de lotes, ofertas, demandas, pedidos, envíos, costos, pagos y reportes.
4. Medir latencia, errores, reintentos, duplicados, pérdida de eventos y observabilidad.
5. Validar backup y restauración en un entorno separado.
6. Emitir checklist de lanzamiento con evidencia de cada criterio; producción sólo con autorización expresa.

## 13. Criterios verificables de aceptación

- [ ] Toda operación crítica tiene actor, disparador, estados, transiciones permitidas, evidencia, excepción y evento de cierre.
- [ ] La segregación tenant/location y por recurso pasa pruebas negativas en API y RLS.
- [ ] Las migraciones 044–047 están integradas en orden y validadas en PostgreSQL.
- [ ] El usuario asignado no obtiene permisos de escritura por el solo hecho de estar asignado.
- [ ] Maker-checker impide autoaprobación también en SQL.
- [ ] MFA/AAL2 se valida en backend para operaciones de riesgo y hay recuperación de cuenta probada.
- [ ] El matching no declara compatible una calidad sin evidencia.
- [ ] Conversión de unidad, moneda, presentación y precio es reproducible y auditable.
- [ ] Costos directos, indirectos, trabajo no remunerado, depreciación y gastos posteriores están documentados sin doble conteo.
- [ ] El precio neto utiliza cobros y deducciones reales, no sólo referencias publicadas.
- [ ] Cada pronóstico tiene backtest temporal, baseline, error por horizonte e intervalo calibrado.
- [ ] Cada recomendación declara fuente, fecha de corte, método, unidad, límites e incertidumbre.
- [ ] Dos organizaciones no pueden consultar ni modificar recursos ajenos, incluso con IDs conocidos.
- [ ] Se han probado fallos, reintentos, duplicados, cancelaciones, devoluciones y conciliaciones.
- [ ] La CI está verde sobre el SHA que se pretende lanzar y la restauración de backup está comprobada.
- [ ] No hay despliegue ni migración productiva sin autorización expresa.

## 14. Decisiones y bloqueos humanos

1. **Seguridad:** autorizar revisión/fusión de #127–#130 en orden después de revisar sus diffs finales; no saltar PR.
2. **IA y coste:** decidir si Acompaña permanece en fallback o si se permite habilitar Workers AI después de verificar plan/cupo. La auditoría no habilitó el binding.
3. **Cron:** confirmar si existe un proceso de negocio que justifique el cron por minuto; el código actual no muestra handler programado.
4. **Producción:** autorizar por separado cualquier migración productiva o nuevo despliegue. No se ejecutó ninguno en esta auditoría.
5. **Datos de piloto:** se requieren registros verificados de una operación agrícola y una pecuaria para calibrar costos, calidad y forecasting; no se inventaron datos ni clientes.

---

## 15. Referencias del repositorio que se deben mantener sincronizadas

- `apps/nodaltra-api/src/agro-network.mjs`
- `apps/nodaltra-api/src/economic-network.mjs`
- `apps/nodaltra-api/src/authorization.mjs`
- `apps/nodaltra-api/src/field-agent.mjs`
- `apps/nodaltra-api/src/agro-economic-intelligence.mjs`
- `apps/nodaltra-api/src/agro-livestock-intelligence.mjs`
- `apps/nodaltra-api/cloudflare.config.ts`
- `packages/nodaltra-postgres-command-ledger/src/postgres-runtime.mjs`
- `packages/nodaltra-postgres-command-ledger/migrations/027_agro_producer_buyer_network.sql`
- `packages/nodaltra-postgres-command-ledger/migrations/037_agro_livestock_operations.sql`
- `packages/nodaltra-postgres-command-ledger/migrations/040_problem_resolution_core.sql`
- `packages/nodaltra-postgres-command-ledger/migrations/041_field_assistance_intakes.sql`
- `packages/nodaltra-postgres-command-ledger/migrations/042_field_intake_events.sql`
- `packages/nodaltra-postgres-command-ledger/migrations/043_producer_voice_evidence.sql`
- `docs/NODALTRA_ACTOR_WORKSPACES_AUTHORIZATION_BLUEPRINT.md`
- `docs/NODALTRA_FUNCTIONAL_GAP_REGISTER.md`
- `docs/NODALTRA_AGENT_ARCHITECTURE.md`

**Estado de esta entrega:** snapshot documental versionado en rama separada. No se hizo merge, deploy, migración productiva, cambio de secretos, cambio de configuración live ni activación de R2/Workers AI.
