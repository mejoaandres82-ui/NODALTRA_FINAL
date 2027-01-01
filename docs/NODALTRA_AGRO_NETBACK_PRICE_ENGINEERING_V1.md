# NODALTRA — Motor de equilibrio, netback y precio v1

**Estado:** motor determinista de preflight económico; no es un pronóstico de demanda, un asesor financiero, una certificación contable ni una orden automática de venta.  
**Dependencias:** PR #137 apilada sobre #136 → #133 → #132 → #127 → #128 → #129 → #130.  
**Ámbito:** un lote Agro, una sucursal y una moneda a la vez.

## 1. Qué responde y qué no responde

El motor ofrece tres resultados separados:

1. **Piso de equilibrio por lote:** costo real neto asignado directamente al lote dividido entre su producción comercializable.
2. **Escenario de precio por margen objetivo:** piso de equilibrio dividido entre (1-m), donde (m) es el margen objetivo explícito en puntos base.
3. **Efectivo recibido por unidad entregada:** solo cuando la cantidad completa del pedido se entregó y los pagos del pedido están liquidados y conciliados por importe y moneda.

No afirma que un precio mayorista sea el precio del productor, que un contrato sea cobro, ni que un costo parcial sea costo total. Las referencias de mercado son contexto y se muestran con etiqueta de no comparable a precio en origen.

## 2. Fundamento y referencias metodológicas

| Fuente | Principio metodológico | Decisión aplicada |
|---|---|---|
| FAO, *Farm business analysis using farm accounting data* y manual de presupuestación | Distingue presupuestos financieros de caja y presupuestos económicos; la evaluación financiera considera flujos monetarios y el presupuesto económico añade factores imputados como trabajo familiar, tierra y capital. | Dos alcances explícitos: `cash_operating` y `full_economic`. No se mezclan. |
| FAO, *Farm management and farm business analysis* | El margen bruto de una actividad se calcula como ingreso bruto menos costos variables; no equivale a utilidad neta ni incluye automáticamente todos los gastos/activos del negocio. | El tablero no etiqueta un margen parcial como utilidad neta. El precio piso requiere cobertura completa del alcance declarado. |
| FAO, *Marketing costs and margins* | La cotización observada en un mercado y el valor recibido por el productor son distintos; transporte, manejo, comisiones y otros costos comerciales deben separarse al reconstruir valor en origen. | Una cotización SNIIM se presenta como referencia, no como farm-gate price. Costos de comercialización se registran como conceptos separados cuando son reales y asignables. |
| Texas A&M AgriLife Extension, *Calculating Break-Even Prices* | Precio de equilibrio = costo total / cantidad producida o vendible, siempre que ambas magnitudes compartan periodo, base y unidad. | Precio piso = costo real neto asignado / cantidad comercializable, con aritmética entera y decimales fijos. |
| IFRS Foundation, IAS 2 Inventories | El costo de inventario se mide con una política apropiada; para artículos intercambiables, FIFO o promedio ponderado son fórmulas permitidas, y la identificación específica se usa en otros casos. | Este motor no cambia la política de valoración contable ni convierte FIFO/FEFO de picking del almacén en fórmula contable. |
| CINIF, NIF 2026 | La publicación oficial reúne las NIF vigentes al 1 de enero de 2026; el texto completo debe revisarse con el contador de la empresa. | NODALTRA no declara conformidad ni sustituye la política contable que adopte cada organización. |

Referencias consultadas:

- FAO, Farm business analysis using farm accounting data: https://www.fao.org/4/y7217e/y7217e00.htm
- FAO, Farm management and farm business analysis: https://www.fao.org/3/x9447e/x9447e00.htm
- FAO, Marketing costs and margins: https://www.fao.org/4/v8490e/v8490e0b.htm
- Texas A&M AgriLife Extension, Calculating Break-Even Prices: https://agrilifeextension.tamu.edu/library/business-development/calculating-break-even-prices/
- IFRS Foundation, IAS 2 Inventories: https://www.ifrs.org/issued-standards/list-of-standards/ias-2-inventories/
- CINIF, Normatividad NIF 2026: https://www.cinif.org.mx/normatividad_NIF2026.php

## 3. Fórmulas implementadas

Sea:

- (Q_p): cantidad producida en el lote.
- (Q_l): cantidad perdida por eventos de merma confirmados.
- (Q_c=Q_p-Q_l): cantidad comercializable.
- (C_a): suma neta de costos reales directos asignados a ese lote, en unidades menores de una sola moneda.
- (u): unidad comercial del lote.

Piso de equilibrio:

[
P_0=rac{C_a}{Q_c}
]

Precio necesario para un margen objetivo (m) sobre el precio:

[
P_m=rac{P_0}{1-m}
]

El campo `targetMarginBps` acepta 100–9000 puntos base; por ejemplo 2,000 = 20%. La fórmula es algebraica y no estima elasticidad, volumen demandado, probabilidad de venta ni precio óptimo. El margen sobre precio no debe confundirse con markup sobre costo.

## 4. Qué se considera costo completo

Una persona con permiso `agro.cost.coverage.attest` debe declarar por lote:

- periodo inicial y final;
- base `cash_operating` o `full_economic`;
- cada uno de los conceptos del catálogo como incluido o no aplicable;
- nota de alcance y evidencia referenciada cuando exista.

Una declaración completa exige clasificar los 28 códigos del catálogo sin solapamientos. La declaración es una atestación interna de responsable; no es una auditoría ni verificación externa de documentos.

En la base de caja no se admiten como costos incluidos:

- trabajo familiar imputado;
- depreciación de maquinaria;
- costo de oportunidad de la tierra.

Tampoco se habilita un piso de caja si se detectan registros de reconocimiento `capital_service`, `imputed_labor` u `opportunity_cost` asignados al lote. Esos conceptos pueden analizarse bajo base económica, no como efectivo operativo.

## 5. Reglas conservadoras que bloquean el cálculo

- No hay precio piso si (Q_cleq0), no hay costos reales netos o no existe declaración completa.
- Los costos se toman solo cuando están asignados **directamente al lote**. Costos en ciclo o unidad padre dentro del periodo atestado bloquean el cálculo hasta que se distribuyan con un driver medido y una asignación auditable. El motor no los distribuye de forma arbitraria ni arrastra costos de otros periodos.
- Si una categoría se declaró “no aplica” pero sí existen costos reales asignados de esa categoría, la declaración no es consistente y el precio queda bloqueado.
- No se suman monedas distintas ni se convierten divisas implícitamente.
- La atestación debe cubrir las fechas de todos los costos incluidos.
- Estimados, presupuestos y pronósticos no se suman a costos reales.
- Una merma estimada no cambia el volumen comercializable hasta convertirse en evento de merma registrado.
- No existe una conversión implícita de kg a cajas, toneladas, piezas o cabezas.

## 6. Efectivo realizado y netback

Un pedido B2B aceptado no es un ingreso cobrado. El motor consulta:

1. fulfillment vinculado a lote y pedido;
2. cantidad ordenada y entregada;
3. estado de entrega final;
4. pagos por cobrar vinculados al pedido;
5. estado `settled` de cada pago;
6. línea de conciliación con estado `matched`, lote de conciliación `reconciled`, moneda e importes exactos.

Solo si la entrega es completa, unidad y moneda coinciden y el total liquidado/conciliado coincide con el total contractual, se muestra efectivo recibido por unidad entregada.

**Límite actual:** el sistema no clasifica todavía por línea deducciones, descuentos, devoluciones, bonificaciones, retenciones, impuestos y penalizaciones del comprador. Por eso el dato se llama efectivo recibido conciliado, no netback neto definitivo después de todas las deducciones. No se debe presentar como ingreso neto final del productor.

## 7. Referencia de mercado

Si el lote está medido en kg y tiene código de producto, se busca una cotización de referencia que coincida por:

- producto;
- estado;
- moneda;
- unidad normalizada por kg.

La consulta muestra origen, presentación/calidad disponible, fecha, fuente y etiqueta de frescura. Se prohíbe tratar esa referencia como precio recibido en origen. Una cotización mayorista puede servir para contexto o comparación después de descontar costos comerciales medidos; no sustituye una cotización de comprador del productor.

## 8. Seguridad y evidencia

- La lectura requiere `agro.economics.read` y está reservada a propietario/gerente.
- La declaración de cobertura requiere `agro.cost.coverage.attest`, también reservada a propietario/gerente.
- Las declaraciones son append-only, RLS/FORCE RLS por tenant/sucursal y ligadas al actor autenticado.
- Una corrección crea una declaración nueva; no modifica el historial.
- La evidencia almacena folio/hash y metadatos tipados, no documentos arbitrarios ni secretos.

## 9. Aceptación

1. Con cobertura parcial no aparece precio piso.
2. Con costos en varias monedas no aparece precio piso.
3. Con costo real directo al lote, periodo cubierto y clasificación completa, el piso usa importe neto / output comercializable.
4. La merma registrada reduce (Q_c); la merma sin evento no altera el cálculo.
5. Costos de ciclo/unidad no asignados al lote bloquean el precio.
6. Conceptos excluidos que sí tienen costos reales asignados bloquean el precio.
7. Trabajo familiar imputado/depreciación/costo de oportunidad no entran a caja.
8. Una venta en estado aceptado/procesando/despachado no cuenta como entrega final.
9. Un pago pending/settled sin conciliación exacta no cuenta como efectivo realizado.
10. Una cotización mayorista siempre se etiqueta como referencia y no como precio de origen.
11. El margen objetivo es parámetro de escenario explícito, no pronóstico de ventas.

## 10. Fuera de alcance

- Recomendación probabilística de precio/demanda, ML/LLM o elasticidad; esta pieza es determinista.
- Asignación automática de costos padre mediante proxies o promedios no observados.
- Deducciones por línea de liquidación B2B, cálculo netback final, CFDI/SAT, contabilidad certificada o política NIF/IFRS.
- Conversión FX, conversión dimensional o datos faltantes inferidos.

## 11. Prorrateo auditable por volumen original y huella económica

- La ruta `POST /costs/:costEntryId/prorate-cycle` distribuye un costo real todavía no asignado entre los lotes con producción original positiva del ciclo seleccionado.
- La ponderación utiliza `quantity_produced` y la misma unidad física para todos los lotes. No utiliza `quantity_available`, reservas, ventas ni `quantity_lost`; las mermas no alteran la participación histórica del lote en el reparto del costo.
- El reparto usa enteros de unidades menores, método del mayor resto y desempate determinista por ID de lote. La suma asignada es exactamente igual al costo fuente, sin perder ni crear centavos.
- La operación es transaccional e idempotente. Rechaza costos estimados/presupuestados/pronosticados, fuentes revertidas, ciclos con menos de dos lotes y costos que ya tengan asignaciones. No modifica eventos existentes.
- Cada asignación registra el driver `harvested_quantity`, la cantidad producida original y su unidad.
- Cada lectura económica expone `economicContextVersion` y `economicContextSha256`. La huella incorpora cobertura, hashes de las fuentes de costo y asignaciones/reversiones, volumen del lote, costos parentales, cobros brutos conciliados, referencia de mercado, bloqueos y escenario.
- Las ventas solo exponen `grossCashCollectedPerDeliveredUnit` después de entrega total y conciliación del cobro. `netbackPerDeliveredUnit` permanece `null` mientras no haya deducciones conciliadas por línea.
- La huella económica debe ser incorporada por el agente consumidor a su snapshot integral para invalidar una decisión previa ante cambios de costo. No reemplaza el hash integral ni autoriza acciones.
