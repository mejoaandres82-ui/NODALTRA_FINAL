# NODALTRA Agro OS — arquitectura de producto y experiencia

**Documento:** NAOS-PROD-001  
**Versión:** 1.0  
**Fecha:** 28 de diciembre de 2026

## 1. Visión

NODALTRA Agro OS es un sistema operativo especializado en producción, abastecimiento y comercialización agropecuaria. No es un ERP genérico ni un marketplace aislado. Coordina la actividad diaria de productores y compradores y conecta a proveedores, organizaciones y operadores logísticos cuando existe una operación autorizada.

La interfaz debe partir del lenguaje y las tareas del usuario. La profundidad funcional debe estar disponible sin imponerse en cada pantalla.

## 2. Usuarios y espacios operativos

| Espacio | Usuario principal | Trabajo prioritario |
|---|---|---|
| Productor OS | Agricultor, ganadero o unidad mixta | Registrar producción, existencias, costos y ventas |
| Buyer OS | Comprador pequeño/mediano, mayorista o industria | Expresar demanda, comparar oferta y gestionar recepción |
| Supplier OS | Proveedor de insumos, alimento, servicios | Catálogo, disponibilidad, cotizaciones y entregas |
| Logistics OS | Transportista y operador logístico | Capacidad, cotización, envío, entrega e incidencias |
| Organization OS | Cooperativa, unión o agregador | Administrar unidades autorizadas y coordinar oferta conjunta |
| Operations/Intelligence | Responsable operativo y analista | Revisar estados, evidencias, riesgos e indicadores |

Una persona puede tener múltiples roles. La navegación y los permisos se resuelven por sesión, organización, sucursal y perfil; no se crean cuentas duplicadas para cada función.

## 3. Módulos de producto

| Módulo | Capacidad | Estado auditado al corte |
|---|---|---|
| Identity & Organization | Auth, tenant/location, membresías, perfiles de giro | Base existente; configuración y administración completa requieren validación operativa |
| Production Units & Cycles | Unidades, ciclos agrícolas/pecuarios | API y migraciones Agro integradas |
| Lots & Availability | Lotes, cantidad, merma, calidad, reservas | Base transaccional integrada; migraciones 036–039 aún no aplicadas a base activa |
| B2B Network | Ofertas, demanda, matching, orden y reserva | Integrado en main por PR #110 |
| Fulfillment & Traceability | Enlace pedido/reserva/envío, recepción y eventos | Código integrado; requiere prueba de staging |
| Economic Intelligence | Referencias SIAP/INEGI/SNIIM y pecuarias | Datos oficiales disponibles con límites de fuente/periodo; predicción avanzada no equivale a implementada |
| Finance Operations | Costos declarados, pagos registrados y conciliación | No ejecuta transferencias, crédito ni escrow |
| Producer Assistance | Captura guiada y agente de campo | Propuesta desarrollada en PR #91; pendiente de resolver divergencia con main y validar campo |
| Problem Resolution | Casos, observaciones, intervenciones y evaluación causal | PR #111 abierto; no integrado en main |
| Producer Voice Evidence | Contratos de señal/evidencia para testimonios y fuentes | Paquete de contratos inicial en esta rama; API/persistencia aún pendientes |
| Advanced Prediction | Predicción de cosecha, merma y riesgos con backtesting | Parcial/pendiente de evidencia histórica suficiente |

El estado “integrado en Git” no significa “operativo en producción”. El release de cada capacidad depende de staging, validación de permisos, datos y aceptación de usuarios.

## 4. Experiencia del productor

### Vista esencial

Priorizar cinco acciones:
1. Mi producción.
2. Mis productos y existencias.
3. Quiero vender.
4. Mis cuentas y pagos.
5. Necesito ayuda.

La pantalla inicial debe mostrar el siguiente paso útil y las alertas accionables, no 20 tarjetas de métricas.

### Vista avanzada

Permite consultar:
- Unidades y parcelas.
- Ciclos, labores y cosechas.
- Insumos y costos.
- Agua, clima y sanidad.
- Lotes, calidad y mermas.
- Compradores, ofertas y pedidos.
- Logística y trazabilidad.
- Flujo de efectivo e indicadores.

### Interacción guiada

- Una pregunta por paso.
- Botones táctiles grandes.
- Palabras de uso común, con explicación de términos técnicos.
- Unidades junto al campo.
- Ejemplos de captura que no se convierten en datos reales.
- Dictado/voz solo cuando el dispositivo y el permiso lo permiten.
- Lectura de instrucciones para accesibilidad.
- Confirmación antes de enviar, publicar o aceptar.
- Borradores locales claramente identificados como no enviados.
- Ayuda contextual persistente.

La asistencia no infantiliza al usuario ni presupone alfabetización digital. Debe conservar el control y la decisión del productor.

## 5. Experiencia del comprador

La vista del comprador prioriza:
- Demanda activa.
- Solicitudes de cotización.
- Oferta compatible.
- Proveedores autorizados.
- Pedidos y reservas.
- Envíos y recepción.
- Discrepancias de cantidad/calidad.
- Cuentas por pagar y conciliación.

El comprador no puede consultar costos de producción ni inventarios privados del productor. Solo recibe datos publicados y los que se compartan durante una negociación autorizada.

## 6. Visualización de procesos

Los diagramas dinámicos deben explicar estados y dependencias:
- Producción estimada → producción real → lote → disponibilidad.
- Oferta ↔ demanda → match → pedido → reserva.
- Pedido → envío → entrega → recepción → conciliación.
- Incidencia → evidencia → revisión → intervención → evaluación.

Los diagramas son una proyección de datos y eventos reales. No son decoración ni fuente de verdad: las reglas viven en backend/contratos y la interfaz consulta su estado.

Los nodos deben indicar responsable, estado, fecha, bloqueos y evidencia disponible. Un diagrama nunca debe hacer parecer completado un paso que solo está simulado.

## 7. Adaptación por escala

- Micro y pequeño productor: captura mínima, flujos guiados, ayuda humana/IA y unidades habituales.
- Productor pequeño-mediano: costos por ciclo, inventarios por lote, calendario, compradores y análisis de margen.
- Cooperativa o agregador: múltiples unidades autorizadas, agregación, calidad, consolidación de volúmenes y coordinación.
- Comprador pequeño/mediano: demanda simple, abastecimiento recurrente, comparativa de ofertas, recepción y pagos.
- Empresa compradora: controles de volumen, calidad, contratos, cumplimiento y auditoría.

No convertir todas las capacidades empresariales en un requisito para el primer registro.

## 8. Territorio y adquisición

El primer mercado de adquisición definido para el piloto es Puebla, con foco en pequeños y pequeños-medianos productores y compradores del mismo segmento. Querétaro es prioridad para investigación, aprendizaje de cadenas y metodología territorial. La expansión nacional se apoya en el mismo modelo, pero con catálogos, fuentes y reglas regionales.

## 9. Métricas de producto

No medir éxito por usuarios registrados o clics aislados. Medir:
- Productores activos por ciclo.
- Unidades y lotes con actualización reciente.
- Porcentaje de inventario conciliado.
- Compradores activos y demanda con requisitos completos.
- Matching aceptado por las partes.
- Pedidos confirmados y entregas completadas.
- Discrepancias y rechazos por causa.
- Días entre entrega, factura/documento y pago informado.
- Porcentaje de transacciones conciliadas.
- Cambio en precio neto obtenido, cuando la comparación sea válida.
- Tiempo ahorrado en búsqueda/administración, medido con línea base.
- Retención de productores y compradores.

El resultado económico debe calcularse por cadena y segmento; no usar una media nacional para atribuir beneficios a un productor.

## 10. Exclusiones

Restaurant OS, restaurante, cafetería, POS, cocina, menú, mesas y sus integraciones permanecen fuera del producto Agro activo. Los artefactos Koffein se conservan únicamente por procedencia/historial del repositorio.
