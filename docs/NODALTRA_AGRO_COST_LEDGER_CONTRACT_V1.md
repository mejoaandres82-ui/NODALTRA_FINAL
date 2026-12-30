# NODALTRA Agro — contrato de costos por ciclo, lote y hato v1

**Estado:** contrato v1 con migración 049, validadores, API de ledger y captura/consulta UI implementados en una rama de trabajo; pendiente de CI completa y revisión antes de integrar.  
**Dependencia:** PR #133 depende de PR #132 (calidad B2B), que a su vez se integra después de la secuencia de seguridad #127 → #128 → #129 → #130.  
**Migración:** 049 creada y registrada en el manifiesto de PostgreSQL; no se ha aplicado a staging ni producción.  
**Propósito:** calcular costo de producción de caja y costo económico por ciclo/lote/hato, sin duplicar compras, inventario, alimentación, pagos, mermas ni asignaciones compartidas.

---

## 1. Decisión ejecutiva

NODALTRA necesita separar cuatro hechos que actualmente aparecen en módulos distintos:

1. **Compra/recepción:** adquisición de un insumo o servicio y, cuando corresponde, entrada de inventario.
2. **Consumo/incurrencia:** el insumo se usa en un ciclo/lote/hato o el servicio se presta a la producción.
3. **Pago:** se liquida una obligación o se registra una salida de dinero.
4. **Asignación económica:** el costo se atribuye a una unidad productiva, ciclo, lote, hato o animal mediante una regla explícita.

No son el mismo evento y no se deben sumar como si lo fueran.

El principio de NODALTRA debe ser: **el costo de producción nace cuando el recurso se consume o el servicio se presta; la compra genera un compromiso, la recepción puede generar inventario y el pago liquida la obligación.** El costo por producto sólo aparece cuando la fuente está identificada y su asignación no duplica una cantidad o importe ya reconocido.

La primera versión no debe presentarse como contabilidad fiscal, contabilidad financiera ni cumplimiento de SAT. Es un **sistema de gestión de costos y márgenes para decisiones productivas/comerciales**, con exportación y conciliación futura hacia Accountant OS u otro sistema formal.

## 2. Estado real observado en el repositorio

### 2.1 Datos ya disponibles

| Fuente actual | Campos relevantes | Lo que demuestra | Lo que no demuestra |
|---|---|---|---|
| `nodaltra_purchase_orders` y líneas | Cantidad ordenada, unidad, precio unitario, total, moneda, estado | Compromiso de compra y precio pactado | Consumo del insumo en un ciclo |
| `nodaltra_goods_receipts` / líneas | Cantidad aceptada/rechazada y `unit_cost_minor` | Recepción física de insumo o mercancía | Consumo productivo |
| `nodaltra_inventory_movements` | `receipt`, `adjustment`, `waste`, `order_consumption`, `reversal`; cantidad y costo unitario | Ledger append-only de entradas/ajustes/consumo de inventario | Asignación actual de cada consumo a un ciclo/lote Agro |
| `nodaltra_inventory_balances` | Existencia y `average_unit_cost_minor` | Costo promedio móvil por artículo en una sucursal | Costo real por cultivo, ciclo o hato |
| `nodaltra_agro_livestock_feed_records` | Cantidad, unidad, `cost_minor`, moneda, ración y fecha | Costo declarado del alimento suministrado | Si ese alimento fue comprado y ya aparece en inventario; no hay vínculo al movimiento de inventario |
| `nodaltra_agro_loss_events` | Cantidad, unidad y `estimated_value_minor` | Merma física y valor económico estimado perdido | Un nuevo gasto en efectivo o un insumo consumido |
| `nodaltra_payment_records` | Dirección payable/receivable, fuente, importe, moneda y estado | Movimiento financiero registrado y su liquidación | Por sí solo, consumo de insumo o cantidad aceptada del lote |
| `nodaltra_b2b_orders` | Cantidad, precio acordado, total, moneda, estado | Venta negociada/pactada | Cobro recibido |
| `nodaltra_agro_fulfillments` | Pedido, reserva, lote, envío, cantidad y estado | Cantidad asignada al envío y ciclo logístico | Cantidad final aceptada, deducciones y neto liquidado |
| `nodaltra_agro_production_cycles` | Superficie y producción planeada/real, unidad y fechas | Contexto del ciclo de producción | Bitácora completa de prácticas/costos |
| `nodaltra_agro_lots` | Cantidad producida, disponible, reservada, vendida, perdida y unidad | Existencia física comercializable y su conciliación | Costo acumulado de producir el lote |
| `nodaltra_agro_herd_batches` y eventos | Animales, salud, alimento, peso, reproducción y movimientos | Operación del hato y algunos insumos | Volumen producido (litros, huevos, canal, etc.) vinculado a lote/venta |

### 2.2 Riesgo confirmado de doble conteo

La ruta de recepción de compras:
- registra `nodaltra_goods_receipt_lines.unit_cost_minor`;
- actualiza la existencia y el costo promedio en `nodaltra_inventory_balances`;
- inserta un movimiento `receipt` en `nodaltra_inventory_movements`.

Ese importe no debe reconocerse otra vez como costo del ciclo cuando el insumo apenas entra a almacén. Sólo cuando la cantidad se consume en producción pasa a costo productivo.

El evento pecuario `nodaltra_agro_livestock_feed_records` también admite `cost_minor`. Si una compra del mismo alimento llegó a inventario, y después se registra alimento suministrado con costo otra vez, se podría contar el mismo recurso dos veces. Antes de integrar esos dos caminos debe existir una referencia de origen compartida o una política que haga que sólo una fuente reconozca el costo.

Otros casos que NO se deben sumar como costos productivos:
- la orden de compra es un compromiso, no un consumo;
- el pago de una orden liquida dinero, no crea otro costo si éste ya fue reconocido;
- `estimated_value_minor` de una merma representa valor estimado perdido del producto, no otro gasto de producción;
- el total de una orden B2B representa precio acordado, no ingreso recibido;
- los ajustes de inventario no tienen por sí solos el mismo significado que consumo en producción.

## 3. Fundamento metodológico y límite contable

La FAO distingue costo de caja, costos no desembolsados, trabajo propio/familiar, depreciación y costo de oportunidad. También recomienda identificar insumos comprados, activos que prestan servicios durante varios periodos, costos compartidos y asignaciones documentadas. La fuente metodológica localizada es un **borrador de manual de FAO de 2013**, útil como fundamento de metodología de costos, no como ley ni norma contable mexicana:

- FAO, *Cost of production for agricultural products: basic concepts*, especialmente secciones 3.1 y 3.2: https://www.fao.org/fileadmin/templates/ess/documents/meetings_and_workshops/GS_SAC_2013/Improving_methods_for_estimating_CoP/Draft_Manual_on_CoP.pdf
- FAO, *Guidelines for defining financial, economic, environmental and social information*, clasificación de costos absolutos/oportunidad, directos/overhead y fijos/variables: https://www.fao.org/4/W8212E/w8212e06.htm

Para no mezclar gestión y estados financieros:
- IAS 41 cubre activos biológicos y producto agrícola hasta el punto de cosecha; después de la cosecha, IAS 2 u otra norma aplicable puede regir el inventario/producto: https://www.ifrs.org/issued-standards/list-of-standards/ias-41-agriculture/
- IAS 2 describe costos de adquisición, conversión y otros costos necesarios para dejar el inventario en su ubicación/condición actuales, así como fórmulas como identificación específica o promedio ponderado/FIFO cuando corresponda: https://www.ifrs.org/issued-standards/list-of-standards/ias-2-inventories/

NODALTRA no debe asumir que su métrica de margen es igual al costo contable/fiscal. Las políticas de valoración de activos biológicos, inventarios, deducibilidad, IVA, ISR y facturación deben mantenerse en el dominio contable/regulatorio correspondiente.

## 4. Tres vistas de costo que no se deben mezclar

### 4.1 Costo operativo de caja

Mide recursos productivos que generaron una salida de dinero. Es útil para conocer cuánto efectivo se requiere, pero puede omitir servicios recibidos que aún no se han pagado, mano de obra familiar, activos propios y tierra propia.

### 4.2 Costo operativo incurrido

Incluye insumos consumidos y servicios recibidos para producir, aunque el pago siga pendiente. Permite analizar producción del periodo sin distorsionarla por fecha de pago.

### 4.3 Costo económico completo

Añade a los costos operativos:
- mano de obra familiar/propia valorizada;
- servicios de activos propios (depreciación u otra base aprobada);
- uso de tierra propia;
- costo de oportunidad de capital u otros recursos que no tienen desembolso.

La UI debe mostrar las tres vistas con etiquetas. No llamar “ganancia neta” a una cifra que excluye mano de obra propia, depreciación o costos no registrados.

**Control anti doble conteo:** para el mismo activo/periodo, la política de capital debe declarar qué método se usa. No aplicar simultáneamente depreciación completa y un cargo de rendimiento sobre el mismo capital de forma que duplique su servicio. El método y versión quedan registrados.

## 5. Pathway de reconocimiento económico

### 5.1 Compra con inventario

1. Se crea una orden de compra: estado `committed`; no entra al costo de producción.
2. Se recibe físicamente el insumo: se registra recepción e inventario; el importe se conserva como costo del stock.
3. Se consume una cantidad en una actividad/ciclo/hato: se crea el evento de consumo, enlazado al movimiento de inventario y a la asignación Agro.
4. El costo de consumo se calcula con el costo unitario de salida (promedio móvil u otra fórmula aprobada), la unidad base y la cantidad realmente consumida.
5. El pago se registra como liquidación de la obligación, enlazado al pedido/proveedor; no se vuelve a sumar al costo de consumo.

**Invariante:** recepción + consumo + pago no equivalen a tres costos. La compra es existencia; el consumo es costo de producción; el pago es movimiento de caja.

### 5.2 Alimentación pecuaria

Un registro de alimentación debe distinguir:
- consumo medido y cantidad/unidad;
- costo directo declarado cuando no existe inventario controlado;
- consumo de artículo inventariado cuando sí existe movimiento de salida;
- lote de alimento y proveedor;
- costo estimado vs costo real documentado.

**Invariante:** el registro de alimentación enlazado a un movimiento de inventario no genera un segundo costo. En ausencia de inventario, el `cost_minor` del evento de alimentación puede originar el costo consumido. La fuente única queda identificada por tenant, sucursal, evento y componente.

### 5.3 Insumos agrícolas no inventariados

1. Registrar semilla, fertilizante, producto fitosanitario, agua/energía, combustible, renta de maquinaria o servicio.
2. Capturar cantidad, unidad, costo/moneda, fecha, parcela/ciclo, lote o área tratada.
3. Adjuntar factura/recibo/folio cuando exista; permitir declaración sin documento, claramente etiquetada.
4. Asignar el importe directamente al ciclo/lote si se conoce; si es compartido, dejarlo como overhead sin distribuir hasta elegir un driver medido.

### 5.4 Mano de obra y maquinaria

Campos mínimos de actividad:
- persona o cuadrilla, actividad y fecha;
- horas/jornales, tarifa, moneda y tipo (pagado, familiar, propietario, contratista);
- parcela/ciclo/lote/hato;
- para maquinaria: equipo, horas operadas, combustible/energía, operador y actividad;
- evidencia o base de estimación.

La mano de obra no pagada se registra como costo económico estimado, nunca como efectivo desembolsado.

### 5.5 Venta, entrega y cobro

1. Pedido B2B aceptado: ingreso comercial pactado/esperado, todavía no necesariamente cobrado.
2. Envío: cantidad asignada, no prueba definitiva de recepción.
3. Recepción aceptada/rechazada: se debe documentar la cantidad aceptada real por línea/lote.
4. Pago recibido y liquidado: cobro efectivo relacionado con el pedido.
5. Deducciones a cargo del vendedor (flete, comisión, calidad, empaque, financiamiento, penalización) se registran por separado y con evidencia.
6. Sólo cuando el importe recibido y la cantidad aceptada estén conciliados se puede mostrar precio neto realizado por unidad.

**Brecha existente:** el pedido B2B conserva cantidad y precio pactado, y el flujo de pagos conserva importe y estado, pero el modelo inspeccionado no demuestra todavía una liquidación por línea con cantidad aceptada y deducciones comerciales completas. Por ello, la primera versión del ledger de costos no debe publicar automáticamente una recomendación de “precio neto recibido” basada sólo en `total_minor` de pedido.

## 6. Modelo de datos objetivo para la migración 049

La implementación se debe dividir en un hecho de costo de origen y una o varias asignaciones. No crear un costo por cada vista del mismo movimiento.

### 6.1 `nodaltra_agro_cost_entries` — origen del costo

Campos propuestos:

| Campo | Tipo lógico | Regla |
|---|---|---|
| tenant/location | scope | Siempre derivado de sesión autorizada |
| cost_entry_id | UUID | Identidad estable |
| cost_code | catálogo | Código específico (semilla, fertilizante, alimento, labor, energía, agua, maquinaria, sanidad, empaque, almacenamiento, logística, comisión, depreciación, tierra, oportunidad, otro) |
| domain | enum | `crop`, `livestock`, `shared`, `postharvest` |
| record_basis | enum | `actual`, `estimated`, `budget`, `forecast` |
| recognition_basis | enum | `consumed_input`, `service_received`, `capital_service`, `imputed_labor`, `opportunity_cost`, `financing_cost` |
| incurred_at | timestamp | Fecha efectiva de consumo/prestación |
| service_period | dates | Inicio/fin del periodo si el servicio cubre varios días |
| quantity/unit | numeric + code | Cantidad del recurso, cuando aplica; unidad estable |
| amount_minor/currency | bigint + ISO 4217 | Importe no negativo en unidades menores; no usar float |
| tax metadata | optional | Componente/impuesto separado si existe evidencia; no inferir tasa o deducibilidad |
| source_type/source_id/component | key | Referencia tipada a fuente y parte; idempotencia por tenant/sucursal/fuente/componente |
| evidence_status | enum | `declared`, `documented`, `verified`, `disputed` |
| evidence | JSONB controlado | Folio, tipo, hash/URL interna permitida; no almacenar secretos |
| reversal_of | UUID optional | Corrección/reversión append-only de un asiento anterior |
| created_by/created_at | audit | Actor y fecha de registro |

No admitir importes sin moneda, fechas futuras para gasto real, unidades desconocidas ni evidencia con referencias ilimitadas. Los importes estimados no se mezclan en la vista de costo real.

### 6.2 `nodaltra_agro_cost_allocations` — destino del costo

Campos propuestos:
- tenant/location y `allocation_id`;
- `cost_entry_id` de origen;
- destino exactamente tipado: `production_unit_id`, `production_cycle_id`, `production_lot_id`, `herd_batch_id` o `animal_id`;
- `allocated_amount_minor`, moneda derivada de la entrada;
- método de asignación: `direct`, `measured_hours`, `productive_area`, `animal_days`, `consumed_quantity`, `harvested_quantity`, `machine_hours`, `energy_kwh`, `manual_weighted`;
- driver: valor, unidad, periodo, numerador, denominador y fórmula/versión;
- actor, fecha, idempotency key y evidencia opcional.

Las referencias a destino deben validarse contra la misma organización/sucursal. Para objetivos tipados, preferir FK compuesta a las tablas de Agro; evitar un `target_id` polimórfico sin verificación de existencia.

**Reglas obligatorias:**
1. `sum(allocations)` no puede exceder el importe del costo de origen.
2. El importe no asignado permanece visible como overhead pendiente; no repartirlo automáticamente.
3. Una asignación directa debe ser 100% del importe salvo que exista una razón documentada.
4. Una asignación distribuida debe conservar driver/periodo/fórmula para reproducir su cálculo.
5. No editar/borrar una asignación ya publicada: se revierte y registra una nueva.
6. La concurrencia se controla bloqueando la fila del costo de origen al validar el total asignado.

### 6.3 Fuentes de costo y reglas de deduplicación

| Source | Tratamiento v1 |
|---|---|
| `nodaltra_inventory_movements.receipt` | Entrada a inventario; no costo productivo de ciclo/lote |
| `nodaltra_inventory_movements.order_consumption` | Costo de consumo si existe vínculo verificado a actividad/ciclo |
| `nodaltra_goods_receipt_lines` | Recepción/valuación de stock; no duplicar como consumo |
| `nodaltra_agro_livestock_feed_records` | Consumo alimenticio directo sólo si no enlaza a movimiento de inventario |
| `nodaltra_agro_loss_events` | Cantidad perdida y valor estimado en una métrica de merma; no gasto duplicado |
| `nodaltra_payment_records` | Liquidación de payable/receivable; nunca otro costo de producción |
| `nodaltra_purchase_orders` | Compromiso/presupuesto; no costo real |
| `nodaltra_b2b_orders` | Ingreso pactado; no cobro realizado |
| Mano de obra/maquinaria/agua/servicios manuales | Evento de servicio consumido, con base actual/estimada y evidencia |
| Depreciación/costo de oportunidad | Entrada económica no monetaria, con método y base versionados |

Un `source_event_key` único y un `idempotency_key` por entrada deben impedir que el mismo evento se importe dos veces. Si alimentación y consumo de inventario describen el mismo acto físico, ambos deben compartir referencia al evento de consumo o el sistema debe impedir que ambos sean fuente reconocida.

## 7. Catálogos y campos específicos de actividad

### 7.1 Agricultura

| Familia | Campos medibles adicionales |
|---|---|
| Preparación | parcela/ciclo, operación, horas de tractor/maquinaria, combustible, operador, costo/moneda |
| Semilla/plantación | variedad, lote de insumo, cantidad, unidad, superficie, densidad, costo |
| Fertilización | producto/ingrediente, lote, dosis, unidad, superficie, fecha, aplicador, costo |
| Fitosanidad | producto, ingrediente, lote, dosis, superficie/volumen tratado, fecha, aplicador, evidencia |
| Riego | fuente, sistema, duración, caudal o volumen medido, energía, costo |
| Mano de obra | tarea, horas/jornales, cuadrilla, parcela, tarifa, pagado/no pagado |
| Cosecha | cantidad cosechada, unidad, superficie, horas, cuadrilla, maquinaria, costo |
| Poscosecha | clasificación, rechazo, limpieza, empaque, frío, almacenamiento, merma, flete y comisión |

Los valores de dosis, superficie, volumen y rendimiento no se deben inferir de un costo global; el dato medido y su unidad deben permanecer separados.

### 7.2 Ganadería y producción pecuaria

| Familia | Campos medibles adicionales |
|---|---|
| Alimentación | lote/ingrediente, cantidad/unidad, periodo, animales/días, costo, origen inventario o compra directa |
| Sanidad | evento, tratamiento, medicamento, dosis, veterinario, lote de fármaco, costo y retiro |
| Reproducción | servicio, diagnóstico, parto, crías, pérdida y costo de servicio |
| Mano de obra | tarea, persona/cuadrilla, horas, hato/animal, tarifa |
| Instalaciones | uso de corral, equipo, energía/agua, días y base de asignación |
| Producción | litros de leche, huevos/docenas, kg vivo, canal, lana/miel u otro producto por periodo |
| Salida | animales, kg/unidades, categoría/calidad, destino, flete, comisión y aceptación |

**Brecha de producto:** las tablas actuales registran alimentación, salud, peso, reproducción y movimiento de animales, pero no proporcionan una bitácora general de producción real por producto (por ejemplo leche por día, postura o rendimiento de canal) conectada a lotes y ventas. No calcular costo por litro/docena/kg si el output medido no existe.

## 8. Métricas y fórmulas

Sea:
- (C_d): costos directos consumidos/prestados asignados;
- (C_s): costos compartidos asignados mediante driver documentado;
- (C_e): costos económicos no monetarios habilitados (mano de obra propia/familiar, servicio de capital, tierra/opción);
- (Q_p): producto físico producido;
- (Q_m): producto comercializable después de merma/rechazo;
- (Q_a): cantidad aceptada por el comprador;
- (R_c): cobro real liquidado.

### 8.1 Costo de caja operativo

[
C_{caja} = sum C_{d,;cash} + sum C_{s,;cash}
]

Refleja costos productivos desembolsables/consumidos; el estado de pago se reporta aparte para reconocer cuentas por pagar.

### 8.2 Costo operativo incurrido

[
C_{operativo} = C_d + C_s
]

Incluye recursos y servicios realmente consumidos/prestados, pagados o pendientes, pero excluye presupuestos, compromisos y forecasts.

### 8.3 Costo económico completo

[
C_{economico} = C_{operativo} + C_e
]

Los costos no monetarios deben tener método, tarifa/base, periodo y nivel de confianza.

### 8.4 Costo por unidad comercializable

[
C_{unitario} = rac{C_{operativo o economico}}{Q_m}
]

El denominador debe usar una unidad comercial equivalente a la cantidad del numerador. Si hay varios grados/calidades, no mezclar sus cantidades sin una regla explícita.

### 8.5 Precio neto realizado (sólo cuando existe liquidación)

[
P_{neto realizado} = rac{R_c - D_v}{Q_a}
]

(D_v) son deducciones comprobadas a cargo del vendedor (flete, comisión, empaque, penalización, etc.) no incluidas ya en otra partida. El indicador se abstiene cuando falta cantidad aceptada, cobro conciliado o deducciones relevantes.

### 8.6 Margen

[
M_{operativo} = R_c - C_{operativo} - D_v
]

[
M_{economico} = R_c - C_{economico} - D_v
]

Presentar por separado ingreso pactado, facturado, pagado y neto; nunca usar `order.total_minor` como si ya fuera cobro.

## 9. Salidas de decisión comercial

Cada recomendación debe presentar:
- producto, calidad/presentación, ciclo/lote/hato, unidad y geografía;
- costo de caja, costo operativo y costo económico, con fecha de corte;
- cantidad producida, comercializable, comprometida, despachada, aceptada y cobrada;
- precio de referencia de mercado separado del precio transaccionado;
- ingreso pactado, cobro real, deducciones y neto unitario;
- precio mínimo de equilibrio por ubicación (finca/empacadora/destino);
- escenarios conservador/central/favorable con supuestos y cobertura;
- gastos excluidos, asignaciones pendientes y datos faltantes;
- fuentes, evidencia, fórmula/metodología y versión.

El asistente debe explicar qué dato falta y abrir la captura correspondiente. No puede inventar mano de obra, dosis, cantidad consumida, rendimiento, merma, costo o deducción. Un estimado se muestra como estimado, no como real.

## 10. Seguridad, integridad y rendimiento

- RLS + FORCE RLS en tablas nuevas y scope tenant/location derivado de autorización; la UI no determina los IDs de scope.
- Permisos separados para capturar, leer, aprobar/revisar y administrar asignaciones. La cadena #127–#130 debe integrarse antes de habilitar los perfiles assigned-only.
- Ledger de costo y asignaciones append-only; correcciones por reversión.
- Idempotencia en fuentes de inventario, feed, servicio y carga manual.
- Una entrada no se puede leer a través de otra organización o sucursal.
- Índices por tenant/location, periodo, destino tipado, cost_code y source key.
- Queries de reporte agregadas en PostgreSQL y paginadas; no cargar todo el historial en el Worker.
- Moneda ISO 4217 con importe en unidades menores enteras; conversión FX separada, con tasa/fecha/fuente y moneda original preservadas.
- Las unidades de insumo y producto se normalizan con catálogo de dimensión; caja/saco/bulto requiere peso/volumen neto medido o factor específico del producto y proveedor.

## 11. Plan de implementación de la migración 049

1. Crear `nodaltra_agro_cost_entries` y `nodaltra_agro_cost_allocations` con claves compuestas, restricciones, RLS/FORCE RLS, triggers inmutables e índices.
2. Añadir FKs compuestas a unidad/ciclo/lote/hato/animal y fuente cuando el modelo permita una FK segura. Cualquier referencia polimórfica pendiente deberá validarse en trigger.
3. Añadir función transaccional para registrar entrada, fuente y allocations idempotentes; bloquear fila de origen al comprobar suma asignada.
4. Añadir adaptador de feed records: usa cost_minor sólo si no hay fuente de inventario enlazada; si hay movimiento de consumo, el movimiento es fuente canónica.
5. Añadir adaptador de consumo de inventario sólo cuando exista referencia real a ciclo/lote/hato. La recepción `receipt` no crea costo productivo.
6. Añadir endpoint de captura manual para mano de obra/agua/energía/maquinaria con evidencia y destino; el costo familiar/imputado lleva un basis distinto.
7. Crear consultas de costo por ciclo/lote/hato con tres vistas (caja, operativo, económico) y desglose por fuente.
8. Conectar liquidación neta únicamente después de modelar cantidad aceptada y deducciones por línea; no inferirla del pedido.
9. CI PostgreSQL 17/RLS, pruebas de idempotencia, doble conteo, asignaciones, reversión, multi-moneda y aislamiento.
10. Migración sólo en staging descartable tras backup/restore validado; producción requiere autorización independiente.

## 12. Pruebas de aceptación obligatorias

- Crear una orden de compra no aumenta el costo de producción.
- Recibir inventario aumenta cantidad y costo promedio del stock, pero no atribuye automáticamente costo a un ciclo.
- El consumo medido de inventario crea un único costo productivo.
- Un registro de alimentación con origen de inventario no crea un segundo costo por el mismo insumo.
- Una alimentación directa no inventariada conserva cantidad, costo, moneda y evidencia.
- Una merma no se suma automáticamente como gasto ni como compra de insumo.
- Un pago liquidado reduce deuda/caja pero no duplica el costo ya reconocido.
- Una orden B2B aceptada no crea ingreso cobrado; el ingreso real espera liquidación.
- La suma asignada no excede el costo original; lo no asignado se presenta como overhead pendiente.
- Reversión/corrección conserva el historial e invalida el cálculo afectado.
- Un empleado de otro tenant/location no puede leer la entrada ni las asignaciones.
- Estimado, budget y forecast no se suman a la cifra de costo real.
- No hay cálculo unitario si producción comercializable o unidad equivalente faltan.
- El costo por litro/docena/kg no aparece hasta capturar producción pecuaria correspondiente.
- Las conversiones FX conservan moneda/importe originales y tasa de referencia.
- Reportes por periodo no suman costos de servicios que corresponden a otro ciclo.

## 13. Referencias para el equipo

- FAO, *Cost of production for agricultural products: basic concepts* (2013, borrador metodológico): https://www.fao.org/fileadmin/templates/ess/documents/meetings_and_workshops/GS_SAC_2013/Improving_methods_for_estimating_CoP/Draft_Manual_on_CoP.pdf
- FAO, *Guidelines for defining financial, economic, environmental and social information*: https://www.fao.org/4/W8212E/w8212e06.htm
- IFRS Foundation, IAS 41 Agriculture: https://www.ifrs.org/issued-standards/list-of-standards/ias-41-agriculture/
- IFRS Foundation, IAS 2 Inventories: https://www.ifrs.org/issued-standards/list-of-standards/ias-2-inventories/
- University of Florida IFAS, *Knowing Your Product Costs: A Primer for Farmers and Food Entrepreneurs*: https://ask.ifas.ufl.edu/publication/fe1103

## 14. Implementación actual de la rama

La rama `feat/agro-cost-ledger-contract-v1-20261230` contiene:

- `packages/nodaltra-postgres-command-ledger/migrations/049_agro_cost_ledger.sql`: tablas append-only de costos y asignaciones, RLS/FORCE RLS, claves de idempotencia, índices, triggers de validación/reversión y permisos de roles v5.
- `packages/nodaltra-postgres-command-ledger/src/postgres-runtime.mjs`: registro de la migración 049 después de 048.
- `apps/nodaltra-api/src/agro-costs.mjs`: normalización de importes/unidades, contratos de costos/asignaciones, catálogo de evidencia e idempotencia con SHA-256.
- `apps/nodaltra-api/src/agro-network.mjs`: endpoints `GET /costs`, `GET /costs/summary`, `POST /costs`, `POST /costs/:costEntryId/allocations` y `POST /costs/:costEntryId/reversals`.
- `apps/nodaltra-api/src/role-templates.mjs`: plantilla v5; `agro_cost_recorder` solo consulta y captura, no asigna ni revierte.
- `apps/nodaltra-api/src/client.mjs`: captura y consulta dentro del workspace Agro; el rol de costos dispone de una pestaña aislada y los gerentes autorizados pueden asignar, consultar acumulados por destino y revertir con motivo.
- Pruebas unitarias y de integración PostgreSQL 17 para RLS, permisos, idempotencia, duplicidad de origen, límites de asignación, reversión e inmutabilidad; incluye una carrera concurrente que prueba que dos asignaciones simultáneas no pueden superar el costo fuente.
- API y triggers usan advisory locks transaccionales por clave de idempotencia y costo fuente; el runtime conserva las tablas de costos en su catálogo append-only y no recibe UPDATE/DELETE.

### Limitaciones expresas de v1

1. La captura de insumos/servicios Agro aún no cuenta con un almacén Agro de existencias y lotes de insumos conectado al ledger. El adapter `feed_record` sirve únicamente para consumos declarados como no inventariados; no representa control de stock ni prueba por sí solo que el insumo no proceda de inventario.
2. La importación de un registro de alimentación como costo directo exige una confirmación explícita de que no se controla en inventario. Esa confirmación es una declaración del usuario, no una detección automática del movimiento.
3. No existe todavía una conciliación automática de compras, facturas, pagos, cantidades aceptadas, deducciones y liquidaciones netas B2B.
4. La consulta por destino muestra asignaciones netas por concepto, moneda y base; todavía no calcula las vistas completas de costo de caja, operativo y económico, ni costo unitario comercializable.
5. No se convierte moneda ni unidades comerciales heterogéneas. No se recomienda un precio neto hasta integrar output producido, calidad, cantidad aceptada, cobro liquidado y deducciones.
6. La evidencia conserva referencias tipadas; el sistema no autentica facturas, laboratorios o certificados de forma externa. La captura no puede marcar una evidencia como `verified`.
7. Los cálculos de costo por litro, docena, kilogramo o tonelada requieren primero producción real medida, mermas y unidad equivalente; no se infieren del tamaño del hato o de una meta planeada.

## 15. Frontera entre inventario heredado e inventario Agro

La inspección de las migraciones evita conectar modelos semánticamente incompatibles:

- \`010_inventory_ledger.sql\` crea \`nodaltra_inventory_items\`, balances, recetas de producto y \`nodaltra_inventory_movements\`. Sus unidades base son \`g/ml/unit\` y el consumo nace de recetas al aceptar órdenes de producto (\`order_consumption\`). Es un flujo de inventario genérico de recetas/órdenes, no un modelo especializado para semillas, fertilizantes, fitosanitarios, forraje, medicamentos veterinarios o cosechas.
- \`027_agro_producer_buyer_network.sql\` ya contiene unidades productivas, ciclos, lotes Agro, cantidad disponible/reservada, merma, calidad, trazabilidad y reservas B2B. Ese lote es el inventario comercial de producto obtenido; no debe duplicarse con otro saldo de cosecha.
- \`037_agro_livestock_operations.sql\` contiene hato, animales, eventos sanitarios, pesajes, reproducción, movimientos y registros de alimentación. El registro de alimentación conserva costo/moneda y una referencia opcional de lote, pero no es un kardex por lote de insumo ni garantiza una salida de stock.

**Decisión de ingeniería:** no conectar \`nodaltra_inventory_movements\` automáticamente con \`nodaltra_agro_cost_entries\` ni reutilizar las recetas de producto como consumos agropecuarios. La siguiente pieza debe ser un ledger independiente de insumos Agro, con artículos categorizados por uso agrícola/pecuario, lotes de recepción, unidad base declarada por artículo, cantidad disponible, caducidad cuando aplique, proveedor/documento de origen y movimientos append-only. Su consumo deberá crear el costo en la misma transacción y usar una referencia única \`inventory_movement\` como origen para impedir doble reconocimiento. Para evitar falsa precisión, cada consumo debe declarar destino (ciclo, lote, hato/animal o unidad productiva), cantidad, lote de proveedor, moneda y base de valoración. El detalle de método de valoración y la integración con compras/recepciones se especificará tras investigar y probar su aplicabilidad.

**Límites del presente PR:** no crea ese almacén Agro, no altera el inventario genérico ni cambia el saldo disponible de \`nodaltra_agro_lots\`. El registro \`feed_record\` de costo directo sigue siendo una ruta de excepción para consumos declarados como no inventariados.

**Estado operativo:** PR #133 continúa abierta y apilada sobre #132. La migración 049 no se ha ejecutado en ninguna base de datos productiva ni de staging. No se ha desplegado Worker ni modificado secretos/variables.

