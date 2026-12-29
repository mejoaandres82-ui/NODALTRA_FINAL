# NODALTRA Agro OS — flujos operativos

**Documento:** NAOS-FLOW-001  
**Versión:** 1.0  
**Fecha:** 28 de diciembre de 2026

## 1. Criterio de diseño

Cada flujo debe iniciar con una necesidad reconocible por el usuario y terminar con un resultado comprobable. Los flujos guiados pueden ocultar complejidad, pero nunca deben omitir consentimiento, validaciones, estados ni consecuencias comerciales.

El primer circuito de valor es productor → disponibilidad → comprador → pedido → entrega → recepción → conciliación. Los procesos de producción, costos, inteligencia y asistencia alimentan ese circuito.

## 2. Onboarding del productor

1. El responsable de la organización invita al productor; no hay auto-registro público.
2. El productor entra mediante invitación vigente y correo confirmado.
3. El sistema presenta una explicación breve y solicita el tipo de actividad: agrícola, pecuaria o mixta.
4. El productor registra nombre cotidiano de su unidad, municipio y actividad principal.
5. Se crea o vincula una unidad productiva dentro del tenant y location autorizados.
6. El productor elige qué actividad desea registrar primero.
7. El asistente ofrece un siguiente paso, sin completar ni enviar datos sin revisión del usuario.

Criterio de aceptación: una persona sin experiencia digital puede completar el primer registro con ayuda contextual, sin tener que configurar catálogos ni permisos administrativos.

## 3. Registro de producción

1. Seleccionar unidad productiva.
2. Elegir cultivo/especie o actividad.
3. Registrar ciclo, fechas y superficie o tamaño de explotación cuando aplique.
4. Registrar producción estimada o real, indicando claramente el tipo de dato.
5. Al cosechar/producir, crear un lote con cantidad y unidad.
6. Registrar pérdidas y controles de calidad como eventos separados.
7. Conciliar la cantidad física con existencias, reservas y ventas.

Criterio de aceptación: el sistema nunca transforma una estimación en inventario disponible automáticamente.

## 4. Registro de disponibilidad

El usuario debe separar:
- Existencia física.
- Cantidad reservada.
- Cantidad comprometida fuera de NODALTRA.
- Cantidad para autoconsumo o uso propio.
- Cantidad ofertable.
- Calidad y condiciones de conservación.
- Fecha y ubicación de disponibilidad.

Una cantidad ofertable debe estar vinculada a un lote. El usuario debe confirmar su publicación. La expiración o cambio de disponibilidad debe invalidar o actualizar coincidencias conforme a reglas del servidor.

## 5. Onboarding y demanda del comprador

1. Identidad del comprador y organización.
2. Actividad y destino de uso.
3. Producto requerido.
4. Cantidad mínima/objetivo/máxima y unidad.
5. Requisitos de calidad, presentación y documentación.
6. Municipio de entrega y ventana de recepción.
7. Precio objetivo o modalidad de cotización, si se proporciona.
8. Confirmación del comprador antes de publicar demanda.

Una solicitud de compra privada no se expone a otros compradores. La demanda pública solo comparte campos expresamente autorizados y nunca revela identidad/contacto privado.

## 6. Matching explicable

Filtros obligatorios:
- Producto y categoría compatibles.
- Unidad convertible o exactamente igual.
- Moneda y modalidad de precio compatibles.
- Cantidad dentro de límites permitidos.
- Estado de oferta y demanda activos.
- Ventana de disponibilidad compatible.
- Requisitos de calidad y ubicación viables.

Puntuaciones secundarias pueden considerar distancia estimada, precio objetivo, volumen y fechas, pero el resultado debe explicar coincidencias y exclusiones. No llamar a un score determinístico “predicción de IA”.

## 7. Negociación y pedido

1. El productor decide responder a una demanda o aceptar una solicitud.
2. Ambas partes revisan producto, lote, volumen, precio, unidad, calidad, origen/destino, fechas, transporte y términos de pago.
3. El servidor valida disponibilidad y permisos.
4. La función transaccional crea el pedido y reserva inventario con idempotencia y bloqueo de concurrencia.
5. El vendedor acepta, rechaza o propone cambios según la máquina de estados.
6. Los cambios relevantes generan un nuevo snapshot o versión; no se altera silenciosamente el acuerdo original.

NODALTRA no ejecuta negociación autónoma ni acepta términos en nombre del productor.

## 8. Entrega, recepción y liquidación

1. Crear o asociar envío con el pedido reservado.
2. Asignar transportista y registrar ventana de carga.
3. Registrar salida, tránsito, incidencias y llegada.
4. Registrar cantidades entregadas y recibidas, evidencia y discrepancias.
5. El comprador confirma recepción.
6. El vendedor y comprador registran la liquidación y pagos según sus permisos.
7. Conciliar importe acordado, deducciones, importe pagado y saldo pendiente.

Criterio de aceptación: el estado final refleja evidencia de entrega y conciliación; no afirma que NODALTRA haya transferido dinero.

## 9. Reporte de inconformidad o problema

El usuario debe poder explicar en palabras propias qué ocurrió, qué producto o actividad fue afectada, cuándo y dónde (municipio, no domicilio exacto), qué consecuencia tuvo y qué ayuda solicita.

La captura debe ser progresiva:
- Primero, texto libre o dictado.
- Después, selección opcional de categoría.
- Luego, producto/actividad y etapa operativa.
- Finalmente, impacto económico o físico cuando la persona lo conozca.

No se debe obligar a estimar importes, asignar culpas ni seleccionar una categoría técnica para enviar el reporte. La ausencia de dato es válida.

Los incidentes de seguridad requieren canal restringido: no pedir nombres de presuntos responsables, rutas exactas, coordenadas ni detalles que pongan en riesgo al denunciante.

Un reporte de campo y una evidencia de investigación externa son tipos de dato distintos. El reporte no se publica a compradores ni se agrega a investigación pública sin consentimiento específico.

## 10. Investigación y resolución

La capa de investigación conserva testimonios, fuentes periodísticas, afirmaciones, métricas, contradicciones y corroboración. Los casos operativos conservan su tenant, responsable, prioridad, estado y acciones autorizadas.

El agente puede resumir, clasificar provisionalmente y solicitar información faltante. La creación de un caso, asignación de intervención, contacto externo o cambio comercial requiere autorización humana.

Una intervención debe documentar mecanismo esperado, responsable, plazo, riesgo y evidencia para evaluar resultado.

## 11. Flujos que requieren fallback o intervención humana

- Si no hay conectividad, guardar un borrador local; no afirmar que se envió.
- Si no hay dato confiable de precio, mostrar “sin referencia disponible”.
- Si no existe inventario verificado, mantener la oferta como estimada o borrador.
- Si la calidad es discutida, registrar discrepancia y revisión; no emitir certificación.
- Si hay sospecha sanitaria, escalar a técnico/veterinario; no emitir diagnóstico definitivo.
- Si una condición comercial no es clara, detener la confirmación y solicitar revisión.
- Si no se conoce el monto de una pérdida, permitir continuar sin cifra.

## 12. Primer recorrido de aceptación comercial

El primer circuito debe probarse con dos tenants independientes:
1. Productor registra unidad, ciclo, lote y cantidad ofertable.
2. Comprador publica demanda compatible.
3. Matching devuelve motivo y límites de compatibilidad.
4. Productor decide responder.
5. Pedido y reserva se crean una sola vez.
6. El vendedor acepta.
7. Se asocia envío y se registra recepción.
8. Se registra pago informado/conciliación.
9. Ambos tenants solo consultan sus datos autorizados.
10. Inventario, pedido, fulfillment y conciliación conservan historial consistente.

La validación de campo adicional debe confirmar que los usuarios entienden cada estado y que la experiencia puede completarse con conexión intermitente.
