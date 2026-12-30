# NODALTRA — Inventario de insumos agropecuarios v1

**Alcance:** artículos de insumo, compras, recepciones parciales, lotes de proveedor, existencias por lote, consumo hacia producción, merma/ajuste y trazabilidad.  
**Estado:** diseño de ingeniería para PR #134; no representa cumplimiento contable, sanitario o fitosanitario certificado.  
**Dependencia:** rama apilada sobre PR #133, que a su vez depende de PR #132 y de la cadena de seguridad #127 → #128 → #129 → #130.

## 1. Hallazgo del sistema existente

El repositorio tiene dos modelos que no se deben confundir:

1. El inventario de `010_inventory_ledger.sql` está basado en ingredientes y recetas de órdenes de producto. Aceptar una orden puede crear un movimiento `order_consumption`; sus unidades base se limitan a `g/ml/unit`. No representa de forma suficiente la compra y consumo de semilla, fertilizante, fitosanitario, alimento, medicamento veterinario o empaque agrícola.
2. El dominio Agro ya dispone de unidades productivas, ciclos, lotes de producto cosechado, cantidades disponibles/reservadas, merma, calidad, trazabilidad y reservas B2B en `027_agro_producer_buyer_network.sql`. Ese lote es producto obtenido para comercialización, no almacén de insumos.
3. El dominio pecuario registra alimento administrado en `037_agro_livestock_operations.sql`, incluyendo cantidad, unidad, costo, moneda y referencia de lote; todavía no controla existencias por lote ni demuestra una salida de almacén.

La compra/recepción compartida sí existe: `nodaltra_purchase_orders`, `nodaltra_purchase_order_lines`, `nodaltra_goods_receipts`, `nodaltra_goods_receipt_lines`, `nodaltra_supplier_accounts` y `nodaltra_supplier_items` se definen en `017_economic_network.sql`. El endpoint de recepción actual suma stock solo cuando una línea usa `inventory_ingredient_id`, el puente del inventario genérico. PR #134 añade una segunda salida tipada hacia insumos Agro sin reutilizar ese puente.

## 2. Evidencia técnica y normativa consultada

| Fuente | Hallazgo verificable | Aplicación al diseño | Límite |
|---|---|---|---|
| IFRS Foundation, IAS 2 Inventories, página oficial vigente consultada el 30-12-2026 | IAS 2 trata el costo de inventarios y su reconocimiento; permite identificación específica para artículos no intercambiables y FIFO o promedio ponderado para intercambiables. La fórmula se aplica de manera consistente a inventarios de naturaleza/uso similar. | Separar existencia física, valor y costo consumido; mantener fórmula de costo como política explícita, no como inferencia del precio de lista. | La implementación v1 registra costo operativo específico por lote y no se declara libro contable IFRS ni motor general de FIFO/promedio. |
| CINIF, NIF 2026, página oficial | La edición 2026 declara reunir las NIF vigentes al 1-ene-2026. | La implementación mexicana debe quedar alineada con la política contable que use cada empresa. | El texto completo de NIF 2026 no es de acceso abierto en la página consultada; no afirmamos certificación NIF C-4 ni sustituimos al contador. |
| CINIF, Informe anual 2018 | Describe la aprobación de NIF E-1 Actividades agropecuarias, con vigencia desde 1-ene-2020, para actividades agrícolas, pecuarias, forestales, pesqueras, apícolas, hortícolas y otras. | Mantener separada la transformación biológica y el producto agrícola hasta cosecha del inventario de insumos comprados; el lote cosechado permanece en el dominio Agro existente. | Para una política financiera vigente se debe comprobar el texto 2026 y sus mejoras con el contador; el informe anual no es el texto íntegro de la norma. |
| FAO e IFIF, *Good practices for the feed sector*, Animal Production and Health Manual 24, 2020, Table 4 | Recomienda identificar proveedor, cantidad y tipo de ingrediente; conservar certificados/análisis disponibles, lote de proveedor, peso recibido, inspección, lotes rechazados, asignar lote interno único y vincularlo a recepción y almacenamiento. | Capturar lote proveedor + lote interno, cantidades aceptadas/rechazadas, inspección, ubicación y vínculo a producción para alimentación animal. | Es una guía de buenas prácticas para el sector de alimento animal; no se presenta como ley mexicana aplicable a todo insumo. |
| FAO, *Pesticide stock planning and recording systems* | Para almacenes de plaguicidas recomienda registrar recibido, existencia y salida, mantener por consignación separada, fecha de recepción, etiqueta, vida útil, inspección y disposición; documenta FIFO y manejo seguro. | Lote por recepción, fecha/expiración/etiqueta, status cuarentena/bloqueado, movimiento de salida y registro de disposición. | Guía técnica de almacenamiento de plaguicidas; la regla concreta de caducidad/uso depende de etiqueta, registro y autoridad aplicable. |
| ISO 22005:2007, *Traceability in the feed and food chain* | Define principios y requisitos básicos para diseñar e implementar trazabilidad en la cadena de alimentos y piensos. | Mantener relación hacia atrás con proveedor/recepción y hacia adelante con ciclo, lote, hato/animal o unidad productiva. | PR #134 no declara conformidad ni certificación ISO 22005. |
| FAO, *How do I keep track of the results of feeding?* | Para alimento comprado recomienda registrar fecha de entrega, fabricante, producto, número de lote, cantidad entregada y costo por unidad de peso; el historial sirve para comparar desempeño por lote/ciclo. | Captura de lote/fecha/cantidad/costo y enlace a registro de alimentación. | La publicación está orientada a sistemas acuícolas; se usa como ejemplo técnico de registros de alimento, no como norma universal de ganadería. |

### Referencias

- IFRS Foundation. IAS 2 Inventories. https://www.ifrs.org/issued-standards/list-of-standards/ias-2-inventories/
- IFRS Foundation. IAS 41 Agriculture. https://www.ifrs.org/issued-standards/list-of-standards/ias-41-agriculture/
- CINIF. Normatividad NIF 2026. https://www.cinif.org.mx/normatividad_NIF2026.php
- CINIF. Informe anual 2018. https://www.cinif.org.mx/assets/informes/informe_anual_2018.pdf
- FAO & IFIF. 2020. *Good practices for the feed sector — Implementing the Codex Alimentarius Code of Practice on Good Animal Feeding*, FAO Animal Production and Health Manual 24. https://doi.org/10.4060/cb1761en
- FAO. *Pesticide stock planning and recording systems*. https://www.fao.org/4/V8966E/V8966e03.htm
- ISO. ISO 22005:2007. https://www.iso.org/standard/36297.html
- FAO. *How do I keep track of the results of feeding?* https://www.fao.org/4/s4314e/s4314e0a.htm

## 3. Semántica de eventos: qué aumenta stock, qué es costo y qué es liquidación

| Evento | Existencia del insumo | Costo de producción | Tratamiento |
|---|---:|---:|---|
| Orden de compra creada/aprobada | No | No | Compromiso; no hay recepción ni consumo. |
| Recepción aceptada | Sí | No | Crea lote interno con cantidad, costo de adquisición y referencia de proveedor. |
| Cantidad rechazada | No | No | Se conserva en la línea de recepción con motivo; no entra a existencias. |
| Consumo asignado a ciclo/lote/hato/animal/unidad | Disminuye | Sí, una vez | Crea movimiento append-only y entrada en el ledger de costos en la misma transacción. |
| Merma, derrame, caducidad o daño en almacén | Disminuye | No como costo de producción | Crea evento de pérdida/escritura de stock separado; no contamina el costo productivo del cultivo/hato. |
| Ajuste positivo de conteo | Aumenta | No | Requiere motivo y valor/costo documentado; no se inventa precio. |
| Pago al proveedor | No | No | Liquida cuenta/caja; no duplica el costo del insumo recibido o consumido. |
| Reversión de consumo | Aumenta | Revierte costo | Movimiento compensatorio + reversión de costo/asignación en una misma transacción. |

## 4. Política de lote y costo de v1

- Cada línea Agro de una recepción aceptada crea un lote interno. Puede conservar el lote de proveedor cuando esté impreso en el envase/documento; ambos identificadores se retienen.
- Se registra fecha recibida, fabricación si existe, vencimiento si está indicado, ubicación física, proveedor, documento, cantidad comprada, factor de conversión declarado y cantidad base aceptada.
- La cantidad rechazada no se incorpora. Una recepción parcial no cambia por sí sola la cantidad no recibida.
- Los artículos son lotificables por diseño; el artículo declara si requiere lote del proveedor y fecha de caducidad para autorizar recepción.
- La salida consume un lote explícito. La política operativa de selección se configura como FIFO o FEFO; FEFO se propone como regla de picking cuando hay fecha de vencimiento y se declara como decisión de ingeniería, no como fórmula contable. No se permiten salidas de lote vencido, bloqueado, retirado o en cuarentena.
- La valorización de v1 utiliza el costo documentado del lote seleccionado y cantidad base consumida; el importe de la entrada de costo se calcula en unidades menores de la moneda del lote. No se convierten divisas ni unidades entre dimensiones.
- La fórmula de costo contable que use la empresa (identificación específica, FIFO o promedio ponderado según naturaleza/uso y política) debe confirmarse antes de usar reportes para estados financieros. El ledger v1 es un registro operativo trazable, no una certificación contable.
- El consumo asigna el costo directamente a una sola unidad/ciclo/lote/hato/animal. Si se distribuye un insumo entre varios destinos, se registran consumos separados con cantidades medidas por destino.
- Una salida por merma de almacén disminuye stock y conserva valor de la pérdida, pero no se atribuye a la producción como insumo consumido. El análisis económico posterior podrá presentar la pérdida de almacén por separado.
- La reversión no borra eventos originales. La ruta de reversión de consumo restituye cantidad y genera una reversión del costo enlazada al evento original.

## 5. Contratos de datos v1

### Catálogo de insumos

- Categorías: `seed`, `fertilizer`, `crop_protection`, `feed`, `veterinary_medicine`, `veterinary_supply`, `packaging`, `substrate`, `fuel`, `other`.
- Dominios: `crop`, `livestock`, `shared`.
- Unidad base física: `g`, `kg`, `ml`, `l`, `unit`; no se comparan ni suman unidades distintas.
- Atributos controlados donde correspondan: ingrediente activo, formulación/concentración, registro del producto aportado por usuario, variedad/híbrido, fórmula/grado nutrimental, especie/etapa objetivo, clasificación de almacenamiento, caducidad y si requiere lote de proveedor.
- Los datos declarados por el usuario se etiquetan como declarados/documentados; el sistema no autentica un registro SENASICA o certificado externo.

### Recepción

La línea de compra debe estar vinculada a un `supplier_item` asociado a un `agro_input_item`, cuya unidad base coincida con la unidad del insumo y cuya conversión compra→base quede congelada en la línea de la orden. La recepción añade lote proveedor, caducidad/fabricación, cantidad aceptada/rechazada, motivo de rechazo y referencia del documento. El movimiento de recepción no crea costo productivo.

### Consumo

El movimiento contiene `input_lot_id`, cantidad base negativa, destino tipado, actor, momento, clave de idempotencia y evidencia. En la misma transacción:
1. comprueba existencia disponible, status/caducidad y scope;
2. calcula costo de la cantidad emitida desde el valor remanente del lote;
3. crea evento de consumo append-only;
4. crea `nodaltra_agro_cost_entries` con `source_type='agro_input_movement'` y `source_id=movement_id`;
5. crea asignación a un solo destino productivo.

Una segunda llamada con la misma clave y mismo hash devuelve el resultado original; con payload distinto responde conflicto. La restricción de fuente del ledger impide reconocer dos veces un mismo movimiento.

## 6. Permisos y separación

- `agro_input_storekeeper`: consultar artículos/lotes, recibir y emitir consumos; no crea artículos ni ajusta/reclasifica existencias.
- `agro_input_controller`: consulta, administra catálogo, cuarentena/liberación y ajustes justificados; no aprueba compras ni registra costos manuales.
- `owner`/`manager`: permisos completos de inventario Agro y costos.
- La recepción de una línea Agro necesita `agro.inventory.receive`; una línea de inventario genérico sigue su flujo existente. No se admite que una línea mezcle ambas rutas.
- El acceso sigue limitado por tenant y sucursal con RLS/FORCE RLS. La tabla de movimientos es append-only; el saldo se deriva de eventos y se serializa por artículo/lote bajo bloqueo transaccional.

## 7. Aceptación técnica

1. Una orden de compra no cambia existencias.
2. La recepción aceptada crea exactamente un lote y un movimiento; una recepción reintentada no duplica.
3. La cantidad rechazada nunca aumenta existencias.
4. Dos emisiones concurrentes no pueden dejar saldo negativo.
5. Una emisión genera exactamente un costo por movimiento y una sola asignación tipada.
6. El movimiento de consumo y el costo se confirman o revierten juntos.
7. La misma clave con contenido diferente falla por conflicto.
8. Una reversión restituye stock una vez y revierte la asignación/costo original sin mutar el historial.
9. Un lote vencido, bloqueado, retirado o en cuarentena no se puede consumir.
10. El personal de otro tenant o sucursal no puede consultar, recibir, emitir ni ajustar el lote.
11. Las mermas de almacén no se suman al costo de producción automáticamente.
12. Los pagos no crean nuevos movimientos de costo.
13. No se produce conversión FX o unidad implícita.
14. No se utiliza ni modifica `nodaltra_inventory_movements` ni las recetas de órdenes de producto.
15. No se duplica `nodaltra_agro_lots` ni se cambia la disponibilidad del producto cosechado.

## 8. Fuera de alcance explícito

- Contabilidad/fiscalidad certificada, conciliación automática de CFDI/SAT y declaraciones.
- Aprobación sanitaria/fitosanitaria automática, autenticación de registros y certificados con SENASICA/terceros.
- Formulación nutricional, dosis agronómicas y recomendaciones de aplicación; son otro flujo de decisión y seguridad.
- Conectividad de básculas/IoT, GPS de almacén, lotes compuestos/mezclas, transferencias entre sucursales y conversión entre monedas/unidades heterogéneas.
- Ajustes automáticos por pérdidas, caducidad o inventario negativo; toda corrección debe ser explícita, autorizada y auditable.

## 9. Implementación registrada en la rama

La rama \`feat/agro-input-inventory-ledger-v1-20261230\` contiene el primer vertical end-to-end:

- \`050_agro_input_inventory_ledger.sql\`, registrada después de 049 en \`MIGRATION_FILES\`: catálogo Agro, links a SKU de proveedor, snapshots de unidad/factor de compra, lotes internos, movimientos, estados de lote, RLS/FORCE RLS, ACL y triggers de origen/cantidad/costo/inmutabilidad.
- \`agro-input-inventory.mjs\`: creación de artículos, lectura de existencias y movimientos, recepción por lote, consumo FIFO/FEFO, merma, ajuste, reversión y transición de estado. Cantidad con aritmética entera de millonésimas y dinero en unidades menores enteras.
- \`economic-network.mjs\`: la línea de compra puede seleccionar un SKU del proveedor ya vinculado a un artículo Agro; congela artículo, unidad base y factor. La recepción aceptada genera lote interno y movimiento de recepción; la rechazada no genera stock. El costo productivo se origina solo al consumir un lote.
- \`agro-network.mjs\`: endpoints autenticados para artículos, lotes, saldos, movimientos, consumo, ajustes, merma, reversión y estados.
- \`role-templates.mjs\` versión 6: roles \`agro_input_storekeeper\` y \`agro_input_controller\`; owner/manager reciben permisos completos. Las tablas de eventos quedan append-only en el reconciliador ACL.
- UI: pestaña **Insumos y almacén**, formularios guiados para artículos, lotes, consumo y ajustes; formulario de SKU de proveedor y campos de lote/fecha/inspección en recepción. El almacenista ve una entrada independiente **Recepciones de insumos** y solo órdenes emitidas con líneas Agro; no obtiene permisos para administrar proveedores, crear/aprobar compras ni ver líneas de inventario genérico.
- Los perfiles nuevos \`crop_producer\`, \`livestock_producer\` y \`mixed_agro_producer\` incluyen \`procurement\` por defecto. No se ha reescrito el perfil JSON de organizaciones existentes. El modo de inventario genérico \`inventoryMode\` permanece en \`none\`; las recepciones Agro no escriben en \`nodaltra_inventory_movements\`.

### Integridad adicional

- El mismo movimiento \`consumption\` referencia exactamente un costo de origen y una asignación completa a un único destino productivo. Un movimiento no puede generar dos costos; la restricción de fuente del ledger 049 evita el doble reconocimiento.
- La reversión de consumo crea un movimiento compensatorio y revierte la entrada/asignación de costo original; los hechos anteriores no se actualizan.
- Un lote recibido, su línea de recepción y su snapshot de compra quedan inmutables después de crear el lote. El estado cambia mediante eventos append-only.
- Los locks por lote serializan consumos concurrentes. PostgreSQL vuelve a comprobar saldo físico y valor, y no permite saldo negativo.
- Los movimientos y lotes están limitados por tenant/sucursal. La tabla de stock no necesita guardar una segunda cifra mutable: cantidad y valor se derivan del kardex append-only.

## 10. Validación automatizada registrada

HEAD comprobado: \`3ce5fd63f2ccd9d8003ccd044fd621397dd1360f\`.

- API tests: PASS.
- Business model registry tests: PASS.
- Worker build: PASS.
- Asset budget: PASS.
- Backup/restore shell checks: PASS.
- PostgreSQL 17 ledger + identity/RLS integration: PASS.
- Security guard: PASS.
- En la integración PostgreSQL se crea proveedor/SKU/orden, se aprueba por otra identidad (maker-checker), se recibe cantidad aceptada y rechazada, se genera lote Agro, se comprueba que no se movió el inventario genérico, se consumen 10 kg y se registra costo/asignación, se valida idempotencia y payload conflictivo, se revierte, se prueban dos consumos simultáneos de 30 kg sobre un lote de 50 kg y se verifica inmutabilidad.
- El backup cifrado y el despliegue/verificación del Worker productivo se omiten en esta rama. Ninguna migración 050 se ejecutó fuera de PostgreSQL efímero de CI.

## 11. Límites operativos de la primera versión implementada

1. La valoración de lote usa el importe de la línea de compra aceptada, antes de repartir impuestos, flete, seguros, derechos o costos de recepción. No es costo puesto en almacén completo ni costo fiscal/contable certificado.
2. FIFO/FEFO gobierna la selección física de lotes; no declara por sí mismo que la fórmula contable de inventario de la empresa sea FIFO, promedio ponderado o identificación específica. Esa política debe confirmarse con su responsable contable antes de estados financieros.
3. No hay conciliación automática con CFDI/SAT, pagos, notas de crédito ni discrepancias factura–pedido–recepción. El folio/certificado se registra como referencia declarada; no se valida frente a un tercero.
4. Una recepción parcial crea lote con el volumen aceptado; el rechazo permanece en la recepción y no aumenta existencias. El proveedor puede reponer la parte rechazada con una nueva recepción.
5. Los factores de conversión se capturan y congelan por SKU de proveedor. No hay conversión entre dimensiones (kg↔l, unidad↔kg) ni conversión FX implícita.
6. La merma de almacén se conserva como salida de inventario separada; no se capitaliza al costo del cultivo/hato automáticamente.
7. No hay transferencias entre sucursales, lotes mezclados/compuestos, salidas IoT, códigos de barras, sensores de temperatura, conteo cíclico asistido ni fórmulas de aplicación/dosis.
8. Una fecha de caducidad se controla cuando el artículo la exige; el sistema excluye lotes vencidos y estados no disponibles del consumo, pero no interpreta etiquetas ni confirma autorizaciones de SENASICA.
9. La habilitación nueva de \`procurement\` aplica a perfiles creados con las plantillas actualizadas; las organizaciones previas requieren revisar/activar el módulo conforme a su política, sin una migración automática de sus configuraciones.

**Estado de integración:** PR #134 se abrirá como draft, apilada sobre la rama de PR #133. No se ejecutó migración en staging/producción; no hubo deploy, cambios de secrets, R2 ni activación de Workers AI.

