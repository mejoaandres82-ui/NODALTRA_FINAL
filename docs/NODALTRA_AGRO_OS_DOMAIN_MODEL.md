# NODALTRA Agro OS — modelo de dominio

**Documento:** NAOS-DOM-001  
**Versión:** 1.0  
**Fecha:** 28 de diciembre de 2026  
**Base de código auditada:** main, commit 1330490988d6ff4aa31997e327e0c36d0dd017fd  
**Naturaleza:** modelo objetivo y mapa de capacidades; no afirma que cada entidad esté implementada.

## 1. Propósito

NODALTRA Agro OS coordina la actividad de unidades productivas agrícolas y pecuarias, compradores, proveedores, organizaciones y operadores logísticos. Su unidad de diseño no es una pantalla ni un módulo aislado: es la operación económica y física que conecta recursos, producción, disponibilidad, comercialización, entrega y cobro.

El modelo debe representar al pequeño productor sin obligarlo a adoptar la estructura administrativa de una empresa grande. La complejidad se incorpora gradualmente y permanece disponible para compradores, cooperativas y organizaciones que la necesitan.

## 2. Contextos de dominio

| Contexto | Responsabilidad | Fuente de verdad |
|---|---|---|
| Plataforma e identidad | Tenants, sucursales, usuarios, membresías, permisos y configuración | PostgreSQL + Supabase Auth |
| Unidad productiva | Fincas, ranchos, parcelas, establos, granjas, apiarios, centros de acopio y ubicaciones | Registro operativo Agro |
| Producción | Ciclos, cultivos, especies, lotes, cabezas, actividades y resultados | Dominio Agro/Pecuario |
| Inventario y disponibilidad | Existencia física, reservas, pérdidas, compromisos y cantidades libres | Ledger y funciones transaccionales |
| Calidad y trazabilidad | Inspecciones, eventos, origen, movimientos y evidencia | Historial append-only |
| Red comercial | Oferta, demanda, matching, pedido y reserva | Red B2B Agro |
| Logística | Transportista, envío, despacho, entrega e incidencias | Dominio económico/logístico |
| Finanzas operativas | Costos declarados, cuentas por cobrar/pagar, pago registrado y conciliación | Dominio financiero existente |
| Inteligencia | Precios de referencia, clima, riesgos, indicadores y predicciones | Fuentes externas versionadas + datos privados |
| Voz del productor y evidencia | Inconformidades, testimonios, fuentes, afirmaciones y corroboración | Contratos de evidencia; persistencia/API por integrar |
| Resolución de problemas | Casos, observaciones, modelos causales, intervenciones y evaluación | PR #111, pendiente de integración |

Los límites de dominio deben ser explícitos, aunque inicialmente se desplieguen como un monolito modular.

## 3. Modelo de participantes

Una persona puede desempeñar varios roles y una organización puede operar varias actividades. No se debe forzar una cuenta diferente por rol.

Perfiles de negocio contemplados por el registro existente:
- Productor agrícola.
- Productor pecuario.
- Productor agropecuario mixto.
- Cooperativa o agregador.
- Empacadora o procesador.
- Comprador mayorista.
- Procesador de alimentos.
- Proveedor de insumos.
- Operador logístico.
- Operador de almacenamiento o cadena fría.

Una organización puede tener sucursales o centros operativos; cada miembro recibe permisos por tenant y ubicación. Los roles comerciales no conceden acceso a los datos privados de otros tenants.

## 4. Entidades canónicas

### 4.1 Identidad y organización

- Tenant: organización que opera NODALTRA.
- Location: sucursal o unidad administrativa/operativa dentro del tenant.
- Membership: relación entre usuario y tenant.
- Role binding: permisos del usuario en el alcance autorizado.
- Business profile: tipo de operación y módulos habilitados.

Los identificadores de tenant y location recibidos del navegador son selectores de contexto, nunca prueba de autorización. El servidor vuelve a resolver la membresía y los permisos.

### 4.2 Producción agrícola y pecuaria

- Production unit: finca, rancho, parcela agrupada, granja, establo, apiario, invernadero u otra unidad operativa.
- Production cycle: campaña, ciclo de cultivo, ciclo pecuario, lote de engorda o periodo de producción.
- Production lot: unidad comercial y trazable de producto.
- Herd: inventario de animales por especie o grupo de manejo.
- Activity record: labor, alimentación, reproducción, sanidad, aplicación o tarea realizada.
- Loss event: merma o pérdida con cantidad, unidad, causa, fecha y evidencia.
- Quality check: evaluación de calidad con método, resultado y responsable.
- Traceability event: acontecimiento del producto o lote.

No se debe confundir una estimación de cosecha con existencia física ni disponibilidad comercial.

### 4.3 Mercado y abastecimiento

- Offer: oferta de venta publicada voluntariamente por una organización y vinculada a un lote existente.
- Demand: necesidad de compra registrada por un comprador.
- Match: compatibilidad explicable entre oferta y demanda.
- Order: acuerdo comercial con snapshot de cantidad, producto, unidad, precio, moneda, calidad, ventanas y participantes.
- Reservation: cantidad inmovilizada para un pedido.
- Fulfillment: vínculo entre pedido, reserva, lote y envío.
- Receipt: confirmación de recepción, cantidades y discrepancias.
- Payment record: registro de una liquidación o pago informado.
- Reconciliation: conciliación operativa del monto debido y el monto pagado.

Una coincidencia no es una venta. Una oferta no garantiza disponibilidad. Una orden no prueba entrega. Un registro de pago no equivale a transferencia ejecutada por NODALTRA.

### 4.4 Inteligencia y evidencia

Se separan tres objetos que no deben mezclarse:

1. **Señal del productor:** reporte que una persona presenta sobre una dificultad propia. Pertenece al ámbito privado de su organización o del canal de atención autorizado.
2. **Evidencia de investigación:** fuente externa o registro de campo que respalda una afirmación sobre el sector. Conserva autoría, medio, fechas, territorio, producto y estado de corroboración.
3. **Caso de resolución:** proceso operativo de una organización para entender una problemática concreta, medirla, asignar tareas y evaluar intervenciones.

Un artículo periodístico no se convierte en un caso del cliente. Una señal de un productor no se publica en la red de compradores. Una hipótesis causal no se presenta como hecho.

## 5. Estados y procedencia

Los datos operativos deben conservar su estado de certeza:
- Declarado por el usuario.
- Estimado.
- Calculado.
- Observado.
- Revisado por un responsable.
- Verificado mediante evidencia identificable.

Los datos externos deben registrar proveedor, título o identificador, fecha de publicación, fecha del periodo medido, unidad, cobertura geográfica, hora de consulta y limitaciones.

Los datos económicos deben distinguir precio solicitado, ofrecido, pactado, recibido en origen, mayorista y consumidor. Los valores estimados deben quedar etiquetados como estimaciones.

## 6. Invariantes de negocio

1. La cantidad disponible de un lote no puede superar la cantidad producida menos pérdidas, reservas y ventas.
2. Una oferta publicada debe referirse a un lote real y a la cantidad autorizada para ofrecer.
3. Una reserva, liberación y cumplimiento deben ser transaccionales e idempotentes.
4. Los eventos de trazabilidad, evidencia, mermas y auditoría no se editan ni borran; las correcciones generan nuevos eventos.
5. La calidad declarada no equivale a certificación oficial.
6. Un perfil o productor no se marca como verificado sin procedimiento, evidencia y responsable.
7. Los datos privados de un tenant no se muestran a otro tenant sin autorización expresa.
8. La IA no aprueba pedidos, precios, pagos, tratamientos veterinarios, aplicaciones agronómicas ni intervenciones.
9. Una predicción no equivale a una observación.
10. La comparación pre/post no demuestra por sí sola causalidad.

## 7. Unidades y normalización

Los valores cuantitativos conservan valor, unidad, moneda, precisión y contexto temporal. No se comparan automáticamente toneladas con kilogramos, litros con kilogramos ni precio en parcela con precio mayorista.

Los códigos de producto, estado, municipio, moneda y unidad deben tener catálogos canónicos versionados. La captura puede aceptar expresiones cotidianas, pero el servidor normaliza a códigos validados y conserva el dato original cuando sea relevante.

## 8. Alcance territorial y comercial

La adquisición inicial prioriza productores pequeños y pequeños-medianos y compradores pequeños y medianos en Puebla. Querétaro se conserva como territorio prioritario de investigación y caso de metodología; no debe confundirse el territorio de investigación con el primer mercado de adquisición.

El modelo debe poder extenderse a las 32 entidades y a diferentes cadenas sin asumir que una estructura productiva representa a todo México.

## 9. Fuera de alcance

La vertical Restaurant OS y sus módulos, flujos e integraciones permanecen bloqueados. No deben habilitarse por reutilización accidental de perfiles, menús o contratos históricos de Koffein.
