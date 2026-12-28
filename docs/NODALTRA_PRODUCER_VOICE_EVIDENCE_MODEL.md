# NODALTRA — modelo de voz del productor y evidencia

**Documento:** NPVE-001  
**Versión:** 1.0  
**Fecha:** 28 de diciembre de 2026  
**Estado:** contrato de conocimiento inicial; requiere integración de persistencia y API.

## 1. Objetivo

Convertir las inconformidades de agricultores, ganaderos y demás participantes del sector en información estructurada, trazable y útil para mejorar operaciones. El sistema conserva lo que la persona dijo, qué hecho describe, qué consecuencia reporta, qué evidencia existe y qué sigue sin comprobarse.

La voz del productor es el punto de partida; las estadísticas, documentos oficiales y datos de mercado sirven para dimensionar y contrastar, no para sustituirla.

## 2. Tres colecciones distintas

### A. Reporte privado de una persona (Producer Signal)

Es una comunicación de un productor o participante sobre una situación que le afecta. Se mantiene en el alcance del tenant/canal de atención autorizado. La persona puede decidir si permite contacto posterior y si sus datos se utilizan en análisis anónimos.

### B. Evidencia de investigación (Evidence Item)

Es un testimonio publicado, una entrevista, declaración colectiva, artículo periodístico, documento, dataset, observación o medición. Conserva fuente original, fechas de acontecimiento y publicación, actor, producto, territorio, afirmación y estatus de corroboración.

### C. Caso operativo de resolución (Problem Case)

Es un proceso asignado a una organización para entender y abordar una dificultad concreta. Puede vincular señales o evidencia autorizadas, observaciones cuantitativas, hipótesis causales, tareas e intervenciones.

No son sinónimos y no comparten automáticamente permisos ni visibilidad.

## 3. Taxonomía inicial

### Dominios
- production
- commercial
- financial
- water_climate
- plant_health
- animal_health
- logistics
- security
- labor_social
- regulatory
- institutional
- other

### Códigos de inconformidad iniciales

| Código | Significado |
|---|---|
| input_cost_high | Insumos/servicios demasiado caros |
| price_below_cost | Precio recibido inferior al costo declarado |
| buyer_unavailable | No se identifica comprador viable |
| buyer_concentration | Pocas alternativas de compradores denunciadas |
| payment_delayed | Pago pendiente o retrasado |
| delivery_rejected | Producto rechazado o recepción detenida |
| quality_deduction_disputed | Descuento o clasificación cuestionados |
| storage_unavailable | Falta de almacenamiento |
| packaging_shortage | Falta de costales/empaque u otros materiales |
| forage_shortage | Falta de alimento o forraje |
| water_unavailable | Agua insuficiente o inaccesible |
| transport_unavailable | Transporte no disponible o demasiado caro |
| credit_unavailable | Crédito insuficiente/inaccesible |
| insurance_claim_disputed | Siniestro o indemnización cuestionados |
| production_loss | Pérdida productiva reportada |
| equipment_unavailable | Maquinaria/refacciones insuficientes |
| technical_assistance_missing | Falta de asistencia técnica |
| sanitary_movement_restricted | Restricción sanitaria de movilización |
| insecurity_or_extortion | Incidente de inseguridad/amenaza/extorsión |
| labor_unavailable | Falta de mano de obra |
| market_requirement_unmet | Requisitos de mercado no satisfechos |
| other | Otra inconformidad |

Los códigos son un vocabulario inicial, no una afirmación de prevalencia ni una lista cerrada. Deben versionarse y ampliarse sin cambiar el significado de registros históricos.

## 4. Estructura mínima del reporte

Cada señal conserva:
- Código y dominio.
- Resumen y relato original en las palabras de quien reporta.
- Fecha del hecho y fecha de reporte.
- Estado y municipio; no requerir domicilio ni coordenada exacta.
- Rol y escala aproximada del participante, cuando la persona quiera declararlos.
- Cultivo, especie o actividad.
- Etapa afectada: insumos, producción, cosecha, almacenamiento, transporte, venta, entrega o pago.
- Impacto con cantidad, unidad, moneda, periodo y certeza, si se conoce.
- Solución intentada.
- Ayuda que solicita.
- Canal de captura y persona autorizada que registró.
- Consentimientos y modalidad de privacidad.
- Referencias a operación/lote/pedido únicamente cuando haya autorización.

La persona puede enviar una señal sin conocer el costo exacto, sin seleccionar un código técnico y sin adjuntar documentos.

## 5. Estructura mínima de evidencia externa

Cada evidencia conserva:
- Tipo: testimonio directo, testimonios múltiples, declaración de organización, reportaje, documento público, estadística oficial, observación de campo, sensor o cálculo.
- Medio/editor/editorial u organización responsable.
- Título y URL original.
- Fecha de publicación y fecha del acontecimiento por separado.
- Entidad, municipio y producto cuando estén documentados.
- Rol del actor que habla; nombre personal solo cuando sea público, pertinente y necesario.
- Resumen fiel.
- Extracto textual corto, limitado a 25 palabras por fuente.
- Afirmación específica que respalda o contradice.
- Estado de corroboración: reported, corroborated, contradicted, insufficient.
- Confianza y razón.
- Duplicados/republicaciones relacionados.

No contar artículos que reproducen la misma entrevista como testimonios independientes. La visibilidad mediática no mide prevalencia.

## 6. Protección y consentimiento

- Los reportes de campo son privados por defecto.
- No compartir con compradores relatos, costos, identidad, ubicación precisa ni detalles de seguridad.
- El permiso para contactar no implica permiso para investigación.
- El permiso para análisis anónimo no implica permiso de publicación.
- La publicación de un caso anónimo requiere consentimiento separado y revisión de riesgo de reidentificación.
- Los reportes de extorsión y amenazas usan privacidad restringida; no pedir nombres de presuntos responsables, domicilios, rutas o coordenadas.
- No enviar relato sensible a un proveedor LLM externo sin base legal, finalidad informada y configuración de privacidad revisada.
- Minimizar datos personales. Guardar identificadores de cuenta de manera separada del relato y limitar quién puede resolver esa relación.

## 7. Calidad y trazabilidad

Clasificar cada afirmación:
- Reportada por una persona.
- Reportada por varias personas.
- Documentada por una fuente.
- Corroborada independientemente.
- Contradicha por evidencia.
- Insuficiente.

La confianza no debe calcularse únicamente por número de artículos. Debe tomar en cuenta independencia de fuentes, proximidad al hecho, metodología, consistencia, documentos disponibles y posibles conflictos de interés.

Todo valor numérico guarda unidad, periodo, geografía y quién lo declaró. Una cantidad declarada no se convierte en pérdida verificada sin evidencia adicional.

## 8. Dedupe y contradicciones

La deduplicación considera URL canónica, título, fecha, cita, persona entrevistada, municipio y acontecimiento. La coincidencia de texto no basta cuando hay distintos eventos.

Las contradicciones se conservan. No borrar la primera versión cuando aparezca una corrección; añadir estado, nota, fuente nueva y vínculo entre afirmaciones.

## 9. Separación de datos

- Public research corpus: fuentes públicas curadas y visibles para analistas autorizados.
- Tenant producer signals: reportes privados de una organización.
- Problem resolution cases: casos operativos de una organización.
- Aggregated intelligence: métricas anonimizadas, con umbral mínimo de agregación y protección contra reidentificación.

La base de investigación no debe exponerse como un buscador de productores, compradores ni quejas identificables.

## 10. Conexión con módulos Agro

| Evidencia o inconformidad | Módulo que puede recibir una señal |
|---|---|
| Precio por debajo del costo | Market Intelligence + Finance |
| Falta de comprador | B2B Network |
| Rechazo/espera en acopio | Quality + Fulfillment |
| Pago retrasado | Finance + Order lifecycle |
| Falta de forraje | Inventory & Availability + Livestock |
| Falta de agua | Production + Risk Intelligence |
| Merma de cosecha | Production + Lots |
| Transporte o pérdida | Logistics + Traceability |
| Incidente sanitario | Livestock/Plant Health + asistencia técnica |
| Extorsión/inseguridad | Canal restringido, no visible en el marketplace |

Una señal puede originar un caso de resolución solo después de revisión y consentimiento/autoridad apropiados. No convertir automáticamente un testimonio en una tarea, reclamación legal o intervención.

## 11. Estado de implementación y límites actuales

La rama de integración Agro conecta el contrato `Producer Signal v1` con persistencia y API privadas:

- `POST /api/field/signals`: guarda el reporte dentro del tenant/sucursal autenticados y exige consentimiento explícito.
- `GET /api/field/my-signals`: permite al productor consultar sus propios reportes y respuestas.
- `GET /api/field/signals`: muestra al equipo solo reportes dentro del alcance autorizado por RLS.
- `POST /api/field/signals/:signalId/events`: añade eventos de revisión, canalización o cierre con mensajes para el productor.
- Migration 043: RLS/FORCE RLS, aislamiento tenant/location, restricción especial de seguridad y triggers append-only.
- El correo de contacto no forma parte del relato ni del objeto normalizado. Se guarda en una columna separada únicamente cuando la persona autoriza contacto, y solo se expone a responsables autorizados. No se envían correos automáticamente.
- Los modos de almacenamiento actuales son `tenant_only` y `restricted`. Los incidentes de seguridad se fuerzan a `restricted` tanto en el validador como en PostgreSQL.

**No está implementado todavía:** ingesta automática de fuentes, un corpus público de investigación, cálculo/publicación de agregados anónimos ni envío automático de comunicaciones. El consentimiento para análisis o para considerar un resumen anónimo se registra, pero no publica ni comparte el reporte por sí mismo. Un resumen futuro requerirá una proyección separada, umbral de agregación, prueba contra reidentificación y revisión humana.

El vínculo de una señal con un Problem Case continúa siendo una decisión posterior de un responsable autorizado; no se convierte automáticamente en una tarea, reclamación legal ni intervención.

Las migraciones 040–043 están versionadas en la rama de integración y aún no se aplican a staging o producción. La evidencia periodística existente tampoco se importará masivamente como hechos verificados: cada registro deberá conservar URL original, fechas, atribución, estatus y revisión humana.
