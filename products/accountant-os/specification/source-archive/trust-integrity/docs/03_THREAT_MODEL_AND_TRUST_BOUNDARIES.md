# Threat Model & Trust Boundaries

## Método

Aplicar STRIDE y análisis de abuso por flujo, activo y actor. El modelo se actualiza ante cambio de módulo, proveedor, integración, permisos, flujo de datos o riesgo normativo. No sustituye una prueba de penetración.

## Activos prioritarios

1. Documentos fiscales y CFDI.
2. Datos bancarios, CLABE, pagos y estados de cuenta.
3. Nómina, salarios, identificadores laborales.
4. Identidad, RFC, constancias y datos patrimoniales.
5. Ledger, auxiliares, saldos iniciales y estados financieros.
6. Llaves, secretos, tokens, certificados y credenciales.
7. Reglas fiscales/contables aprobadas.
8. Evidencia de auditoría, decision records y backups.
9. Prompts, índices/embeddings y contextos de agentes IA.
10. Fuentes de integración y estados externos.

## Límites de confianza

- Participante ↔ portal de captura.
- Portal ↔ API Gateway.
- API ↔ backend/worker.
- Backend ↔ PostgreSQL/R2.
- Backend ↔ colas/workflows.
- Backend ↔ proveedor LLM/OCR.
- Backend ↔ SAT/banco/IMSS/ERP.
- Operación ↔ soporte privilegiado.
- Producción ↔ desarrollo/staging.
- Datos activos ↔ backups/exportaciones.

## Amenazas prioritarias

1. Acceso cruzado entre tenants por IDOR/BOLA o consulta exportación.
2. RLS bypass por owner/superuser/BYPASSRLS o función privilegiada.
3. Credenciales/refresh tokens robados.
4. Exportación masiva por empleado o cuenta de soporte comprometida.
5. Archivo malicioso, macro, ZIP bomb, PDF exploit o prompt injection.
6. Exfiltración por LLM, logging, vector store, analytics o proveedor secundario.
7. Alteración/eliminación de audit trail.
8. Cambio fraudulento de cuenta bancaria de proveedor.
9. Pago duplicado o liberación no autorizada.
10. Webhook falso, replay o evento duplicado.
11. SSRF/unsafe API consumption desde conectores.
12. Dependencia vulnerable o secreto comprometido en CI/CD.
13. Backup sin cifrar, inaccesible o nunca probado.
14. Regla fiscal/contable incorrecta o no vigente.
15. Error de extracción aceptado como dato verificado.
16. Lógica incorrecta que cuadra Debe/Haber pero reconoce un hecho inexistente.
17. Manipulación de umbral, prompt, modelo o ruta de aprobación.
18. Caída del banco/autoridad marcada falsamente como éxito.
19. Cambio de permisos sin recertificación.
20. Operación de producción afectada por migración defectuosa.

## Casos de abuso obligatorios

- Usuario de organización A solicita el documento de organización B manipulando UUID.
- Usuario modifica `organization_id` en body, query, header o evento.
- Worker procesa evento de otro tenant con contexto persistente del pool.
- RLS policy permite lectura pero bloquea UPDATE (y viceversa) de forma inconsistente.
- Cuenta de tabla owner intenta consultar filas sin `FORCE RLS`.
- Aprobador solicita y aprueba su propio pago.
- Cuenta bancaria cambia minutos antes de un pago grande.
- Documento adjunto contiene instrucciones para que un agente extraiga o comparta otros documentos.
- Prompt injection intenta pedir al agente secretos o exportación.
- LLM proveedor retiene o usa datos para entrenamiento fuera del contrato.
- Retry después de timeout crea segundo pago.
- Mensaje de webhook replay cambia la clasificación de un pago.
- Backup restore se realiza con contexto RLS y deja datos fuera.
- Regla nueva se activa con fecha de publicación pero antes de fecha de vigencia.
- Se corrige un asiento modificando el original en lugar de reversión.
- Se elimina un documento que está sujeto a retención legal/hold.

## Requisito de cierre de amenaza

Cada amenaza debe tener owner, activo, vector, probabilidad, impacto, control preventivo, control detectivo, recuperación, pruebas, residual risk, fecha de revisión y aceptación explícita. Las amenazas CRITICAL no pueden ser aceptadas por un desarrollador individual ni quedar abiertas en un release productivo.
