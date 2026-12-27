# NODALTRA Flow Event Contract v1

Contrato neutral de etapas para las verticales del monorepo.

- `eventId`: referencia pseudónima de una etapa, no el ID original del registro.
- `flowRunId`: UUID aleatorio y estable, resuelto mediante una tabla de referencias por ámbito, sistema y tipo de flujo; no es el ID original del agregado.
- `sourceSystem`: sistema que emitió la etapa.
- `flowKey`: familia de proceso (`production_lot`, `shipment`, `document_intake`, etc.).
- `stageKey`: transición concreta que sí ocurrió.
- `outcome`: resultado observado; no inferirlo de la presentación.
- `sequence`: orden lógico dentro del recorrido.
- `occurredAt`: fecha del evento fuente.
- `deliveryStatus`, `attempts`, `consumerAcknowledgements`: telemetría opcional del transporte Outbox/Inbox.

## Privacidad y separación

1. No transportar RFC, correos, teléfonos, nombres de personas, documentos, URLs de archivos, payloads del dominio, IDs de usuario, IDs de tenant ni IDs originales del agregado al navegador.
2. El backend autentica al actor y establece el alcance antes de consultar el feed.
3. Las vistas por persona se filtran en servidor con la identidad autenticada. Las vistas de organización/sucursal exigen un permiso explícito.
4. Core, Accountant y Economic Acquisition son autoridades de datos separadas. Compartir contrato no autoriza a consultar o unir sus bases. La federación entre bases requiere conectores de servicio autenticados y permisos independientes.
5. No se crean pasos hipotéticos. Cada etapa deriva de una transición confirmada, un registro append-only o un evento de sistema.
6. La simulación de interfaz nunca escribe datos de negocio.
