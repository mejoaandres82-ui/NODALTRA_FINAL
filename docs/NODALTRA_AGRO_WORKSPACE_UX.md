# NODALTRA Agro Workspace — UX, operaciones y conectividad

## Objetivo del producto

La interfaz digitaliza el ciclo de trabajo de una unidad agrícola o pecuaria: unidad y parcelas → campaña/ciclo → labores de campo → insumos y costos → agua y sanidad → cosecha y merma → lotes → mercado y compradores → logística → liquidación y trazabilidad. No se diseña como ERP genérico; el acceso principal se organiza por tareas que un productor reconoce.

## Principios de interacción

- Una pregunta operativa por bloque y vocabulario cotidiano; las unidades aparecen junto a cada campo.
- Cada captura muestra sus variables relacionadas antes de confirmar.
- Los estados de operación se explican: estimado, capturado, pendiente de revisión, reservado, vendido, despachado y recibido.
- Los riesgos no ejecutan acciones agronómicas ni comerciales por sí mismos. Sanidad, aplicación de insumos, clasificación de calidad, precios y despacho requieren validación humana.
- Mobile-first, controles grandes, contraste, navegación persistente y una vista simple. En el producto autenticado, la captura offline y sincronización posterior deben implementarse con cola de comandos idempotente y resolución de conflictos, no con escritura silenciosa al navegador.

## Módulos modelados en el Workspace

| Módulo | Variables de trabajo | Salidas que alimenta |
|---|---|---|
| Centro de control | Superficie, rendimiento, cosecha, alertas, costos y saldo por lote | Prioridades del día |
| Unidad y parcelas | Superficie total/activa, ubicación, suelo, riego y parcelas | Ciclo, bitácora, agua |
| Ciclo productivo | Cultivo, variedad, fechas, densidad, semilla, etapa y rendimiento esperado | Producción esperada, cosecha, economía |
| Bitácora de campo | Actividad, parcela, fecha, hectáreas, mano de obra, costo y observaciones | Costos, trazabilidad, agenda |
| Insumos y costos | Semilla, fertilización, sanidad, combustible, mano de obra, maquinaria, agua y existencias | Costo/ha, costo/t, reposición |
| Agua y clima | Lluvia, ET₀, humedad, riego, temperatura y viento | Riesgo de revisión y agenda de riego |
| Sanidad y riesgos | Tipo, severidad, parcela, fecha, acción y seguimiento | Agenda, trazabilidad, revisión técnica |
| Pecuaria | Cabezas, alimento/cabeza/día, precio, agua, incidentes y mortalidad | Consumos y costo del hato |
| Cosecha y mermas | Peso bruto, porcentaje perdido, calidad declarada, fecha y causa | Lote neto e inventario |
| Lotes | Producido, perdido, reservado, vendido y disponible, unidad y calidad | Oferta y logística |
| Mercado y compradores | Producto, volumen, precio objetivo, destino, calidad y ventana | Borrador comercial y orden |
| Logística | Distancia, capacidad, viajes, costo/km, carga/descarga y destino | Costo de flete y eventos de entrega |
| Economía | Costos declarados, rendimiento, volumen comercializable y precio objetivo | Contribución estimada y análisis de sensibilidad |
| Trazabilidad | Eventos enlazados, actor, fecha, unidad, lote y movimiento | Auditoría del ciclo |
| Acompáñame | Tarea elegida, explicación simple y siguiente módulo | Menos errores de captura |

## Mapa de integración: interfaz vs runtime

El contenido /demo.html es un entorno público de demostración aislado. Todos sus valores de unidad, lotes, comprador, clima, costos y eventos son ficticios; el estado se conserva solo en memoria durante la sesión del navegador. No llama APIs, no almacena datos y no transmite ofertas ni órdenes.

En la aplicación autenticada ya existen endpoints protegidos:
- GET /api/agro/livestock?state=MX-QRO: lectura de información pecuaria de referencia SIAP/INEGI, indicadores y las cotizaciones importadas.
- GET /api/agro/economic-intelligence?state=MX-QRO: indicadores económicos y cotizaciones compartidas, con fuente y fecha de observación.
- GET /api/ops/flow-events: observabilidad de eventos confirmados de la plataforma.
- /api/economic/*: red económica existente para proveedores, compras, transportistas, rutas, envíos, pagos/conciliación y marketplace B2B. Sus límites contractuales se documentan en NODALTRA_ECONOMIC_NETWORK.md.

La API `apps/nodaltra-api/src/agro-network.mjs` ya está montada en `apps/nodaltra-api/src/index.mjs` bajo `/api/agro/network`, con sesión, tenant/location, RBAC, permisos de módulo, rate limiting y los bloqueos de Restaurant OS preservados. Las migraciones versionadas 036–039 están en Git y probadas en PostgreSQL aislado, pero todavía **no se han aplicado a ninguna base activa** ni desplegado el Worker.

La red transaccional de productores/compradores fue portada selectivamente y fusionada en el PR #110. El PR #83 quedó cerrado como reemplazado. Acompaña (PR #91) sigue separado y pendiente de una validación de permisos, dependencias y costos/cuotas; Workers AI permanece apagado.

## Datos e indicadores: interpretación correcta

La ENA 2025 muestra presión real en clima, costos de insumos/servicios, comercialización y transporte. Por ello, el orden de los módulos enfatiza agua/clima, sanidad, costos e insumos, mermas, mercado y logística. Las cifras del INEGI se usan para priorizar el diseño de producto, no para inferir resultados de una unidad individual.

Los datos meteorológicos deben guardar proveedor, coordenadas/geografía, fecha de emisión, fecha válida, resolución, unidad, modelo y hora de descarga. ET₀ no es por sí sola la demanda de agua del cultivo; integrar FAO-56 requiere Kc, etapa fenológica, suelo, profundidad radicular y eficiencia de aplicación. Datos SIAP anuales, SNIIM mayoristas y observaciones meteorológicas no deben mezclarse como si fueran datos de igual frecuencia o nivel geográfico.

Los precios mayoristas SNIIM no son automáticamente precio en parcela. La comparación de venta debe descontar calidad, empaque, acondicionamiento, merma, flete, comisión y tiempos. El costo/margen de interfaz se muestra como contribución de escenario, no como utilidad neta o consejo de precio.

## Siguiente integración productiva

1. Ejecutar migraciones 036–039 únicamente en staging aislado, con backup/restore probado y dos tenants de prueba; validar el recorrido ciclo → lote → merma/calidad → oferta/demanda → reserva → envío → fulfillment → entrega y RLS antes de proponer release.
2. Montar sus rutas en el Worker con permisos operations.read, operations.manage, b2b.read y b2b.manage, preservando RLS, tenant/location, idempotencia y el bloqueo de rutas de restaurante.
3. Reemplazar en /campo la simulación por formularios guiados y comandos idempotentes; conservar Acompaña con fallback determinista cuando Workers AI no esté disponible.
4. Conectar primero fuentes públicas ya importadas (SIAP, SNIIM, INEGI); luego calendarizar nuevas ingestas con checksum, unidad, geografía y fecha de corte. NASA POWER, ET₀ FAO-56 y MET Norway requieren conectores y cache explícitos; no se deben presentar como integraciones activas hasta ejecutarlas y validar su frescura.
5. Probar el flujo real con dos tenants en staging: registrar ciclo, labor, insumo, cosecha, merma, lote, oferta, reserva, transporte, entrega y trazabilidad. Confirmar RLS y ausencia de sobreventa.
6. Validar con productores que los campos y términos se entienden; reducir pasos por tarea y habilitar lectura/dictado opcionales en la versión guiada.

## Estado y límites de release

El código autenticado de la red Agro/B2B ya está fusionado en `main` y sus pruebas pasan. Las migraciones 036–039 no se han aplicado a bases activas; el Worker de producción no se ha desplegado. La demo pública sigue usando datos sintéticos; el runtime necesita aplicar migraciones y publicar un release independiente para que los nuevos endpoints funcionen en producción. No se activan R2, Workers AI ni servicios pagados. No hay integración bancaria, facturación CFDI/PAC ni conexión oficial automática SENASICA/SINIIGA.
