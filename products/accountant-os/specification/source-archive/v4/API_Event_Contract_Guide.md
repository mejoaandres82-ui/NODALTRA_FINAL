# NODALTRA Accounting OS — contratos de API y eventos

**OpenAPI:** 3.1.0 · **Rutas:** 73 · **Eventos catalogados:** 58 · **Contratos de módulo:** 26.  
**Estado:** contratos internos proyectados; no desplegados.

`contracts/openapi.yaml` es la referencia HTTP. `contracts/module-contracts.yaml` define el propietario de cada ruta, las dependencias, invariantes, checkpoints, eventos y pruebas. `contracts/*.schema.json` define payloads tipados.

## 1. Reglas transversales de API

- Bearer token/sesión autenticada; el tenant y la entidad se derivan de membresía verificada en backend, nunca se confían del body.
- Toda operación con efectos usa `Idempotency-Key`, `trace_id`, `correlation_id` y, cuando proceda, `If-Match`/versionado optimista.
- El backend valida actor, membership, entidad legal, rol, alcance y facultades en cada solicitud.
- Los comandos contienen referencias de fuente, snapshot de configuración/reglas y payload tipado.
- Las respuestas distinguen `accepted`, `awaiting_information`, `review`, `blocked`, `completed`, `pending_confirmation` y `failed`.
- Timeout de banco/autoridad nunca se convierte en éxito implícito; se conserva como `EXTERNAL_STATUS_UNKNOWN`/`pending_confirmation` hasta confirmación verificable.
- El cliente nunca recibe SQL, secretos, credenciales del SAT/banco ni PII innecesaria.
- Los productores utilizan transactional outbox y los consumidores inbox/deduplicación; la entrega de eventos puede ser al menos una vez.

## 2. Rutas asignadas por módulo

| Módulo | Rutas internas proyectadas |
|---|---|
| M01 — Entity & Accounting Configuration | `/entities`; `/entities/{entityId}` |
| M02 — Master Data Management | `/counterparties`; `/counterparties/{counterpartyId}`; `/counterparties/{counterpartyId}/change-requests`; `/counterparties/{counterpartyId}/versions` |
| M03 — Participant Identity & Access | `/participants`; `/participants/{participantId}/profile` |
| M04 — Dynamic Intake & Forms | `/intake/forms/{formKey}`; `/intake/submissions` |
| M05 — Document Intelligence & Evidence | `/documents/upload-intents`; `/documents/{documentId}/link`; `/documents/{documentId}/verify` |
| M06 — Data Request & Follow-up | `/data-requests`; `/data-requests/{requestId}/assign`; `/data-requests/{requestId}/complete`; `/intake/requests/{requestId}/remind` |
| M07 — Economic Operations Core | `/exceptions/{exceptionId}/resolve`; `/transactions`; `/transactions/{transactionId}/complete`; `/transactions/{transactionId}/validate` |
| M08 — Workflow & Approval Engine | `/approvals/{approvalId}/decision`; `/transactions/{transactionId}/workflow`; `/workflows/{workflowId}/transitions` |
| M09 — Revenue-to-Cash | `/sales/documents`; `/sales/documents/{documentId}/credit-notes`; `/sales/documents/{documentId}/issue` |
| M10 — Procure-to-Pay | `/procurement/orders`; `/procurement/orders/{orderId}/confirm-receipt`; `/procurement/requests` |
| M11 — Expense & Reimbursement | `/expenses/submissions` |
| M12 — Accounts Receivable & Payable | `/payables`; `/payables/{payableId}/schedule`; `/receivables`; `/receivables/{receivableId}/apply-payment`; `/subledgers/reconciliations`; `/subledgers/{subledgerType}/applications` |
| M13 — Treasury & Banking | `/treasury/bank-statements/import`; `/treasury/payment-orders`; `/treasury/payment-orders/{paymentOrderId}/submit`; `/treasury/reconciliations`; `/treasury/reconciliations/{reconciliationId}/resolve-match` |
| M14 — General Ledger & Accounting | `/journals`; `/journals/{journalId}/post` |
| M15 — Tax Compliance & Determination | `/tax/calculation-runs`; `/tax/calculation-runs/{runId}/reconcile`; `/tax/obligations`; `/tax/returns/{returnId}/submit` |
| M16 — Payroll & Social Security | `/payroll/runs`; `/payroll/runs/{runId}/approve`; `/payroll/runs/{runId}/validate` |
| M17 — Inventory & Cost Accounting | `/inventory/counts`; `/inventory/movements` |
| M18 — Fixed Assets & Depreciation | `/assets`; `/assets/{assetId}/depreciation-runs` |
| M19 — Budget & Financial Planning | `/budgets`; `/budgets/{budgetId}/check-availability` |
| M20 — Reporting & Analytics | `/reports/runs` |
| M21 — Audit & Continuous Controls | `/audit/findings`; `/audit/findings/{findingId}/corrective-actions`; `/controls/validation-runs`; `/exceptions/{exceptionId}/reopen` |
| M22 — Period Close & Consolidation | `/close-runs`; `/periods/{periodId}/close`; `/periods/{periodId}/close-check` |
| M23 — Accounting Practice Management | `/practice/clients` |
| M24 — Government Accounting Profile | `/government/budget-events` |
| M25 — Decision Workbench | `/decision-cases`; `/decision-cases/{decisionCaseId}`; `/decision-cases/{decisionCaseId}/decide` |
| M26 — Regulatory & Policy Governance | `/governance/rules`; `/governance/rules/{ruleKey}`; `/governance/rules/{ruleKey}/submit-for-review` |

Cada una de las 98 rutas se asigna a exactamente un módulo. Los paths de esta tabla son internos de NODALTRA; no se deben confundir con APIs públicas de autoridades o bancos.

## 3. Envelope común de comandos

```json
{
  "request_id": "uuid",
  "trace_id": "uuid",
  "correlation_id": "uuid",
  "idempotency_key": "string",
  "legal_entity_id": "uuid",
  "actor": {"type": "user|participant|service", "id": "uuid"},
  "source_refs": [{"type": "document|api_event|transaction|profile", "id": "uuid", "version": "string"}],
  "configuration_snapshot_id": "uuid",
  "rule_snapshot_ids": ["uuid"],
  "occurred_at": "RFC3339 timestamp",
  "payload": {}
}
```

`organization_id` no se acepta como autoridad del cliente. El gateway lo resuelve desde la sesión/credencial y verifica pertenencia a la entidad.

## 4. Envelope de salida

```json
{
  "request_id": "uuid",
  "trace_id": "uuid",
  "status": "accepted|completed|awaiting_information|review|blocked|failed|pending_confirmation",
  "resource_ref": {"type": "transaction", "id": "uuid"},
  "checkpoint_summary": {"pass": 0, "warn": 0, "review": 0, "block": 0},
  "required_actions": [],
  "evidence_refs": [],
  "rule_versions": [],
  "errors": []
}
```

## 5. Eventos

Cada evento sigue `contracts/event-envelope.schema.json` e incluye `event_id`, `event_type`, `schema_version`, `occurred_at`, scope de organización/entidad, agregado, `trace_id`, `correlation_id`, idempotency key, fuente, payload y referencias de evidencia. Evitar replicar PII cuando baste una referencia segura.

### Tipos registrados

| Evento | Uso |
|---|---|
| `participant.invited` | Evento de dominio. |
| `participant.profile.versioned` | Evento de dominio. |
| `intake.request.created` | Evento de dominio. |
| `intake.submission.received` | Evento de dominio. |
| `intake.requirement.missing` | Evento de dominio. |
| `intake.requirement.fulfilled` | Evento de dominio. |
| `document.received` | Evento de dominio. |
| `document.verified` | Evento de dominio. |
| `document.rejected` | Evento de dominio. |
| `economic_event.created` | Evento de dominio. |
| `transaction.created` | Evento de dominio. |
| `transaction.validated` | Evento de dominio. |
| `checkpoint.evaluated` | Evento de dominio. |
| `exception.opened` | Evento de dominio. |
| `exception.resolved` | Evento de dominio. |
| `decision.required` | Evento de dominio. |
| `decision.stale` | Evento de dominio. |
| `decision.approved` | Evento de dominio. |
| `decision.rejected` | Evento de dominio. |
| `workflow.task.assigned` | Evento de dominio. |
| `workflow.approved` | Evento de dominio. |
| `journal.draft.created` | Evento de dominio. |
| `journal.posted` | Evento de dominio. |
| `journal.reversed` | Evento de dominio. |
| `payment.order.approved` | Evento de dominio. |
| `payment.submitted` | Evento de dominio. |
| `payment.confirmed` | Evento de dominio. |
| `bank.transaction.imported` | Evento de dominio. |
| `bank.transaction.matched` | Evento de dominio. |
| `tax.calculation.completed` | Evento de dominio. |
| `tax.return.acknowledged` | Evento de dominio. |
| `payroll.run.approved` | Evento de dominio. |
| `inventory.movement.posted` | Evento de dominio. |
| `asset.depreciation.posted` | Evento de dominio. |
| `budget.commitment.created` | Evento de dominio. |
| `period.close.blocked` | Evento de dominio. |
| `period.closed` | Evento de dominio. |
| `regulatory.source.updated` | Evento de dominio. |
| `rule.version.approved` | Evento de dominio. |
| `rule.version.activated` | Evento de dominio. |
| `entity.configuration.versioned` | Evento de dominio. |
| `expense.approved` | Evento de dominio. |
| `expense.reimbursed` | Evento de dominio. |
| `expense.submitted` | Evento de dominio. |
| `goods.receipt.confirmed` | Evento de dominio. |
| `government.budget.event.recorded` | Evento de dominio. |
| `government.report.generated` | Evento de dominio. |
| `master_data.updated` | Evento de dominio. |
| `payable.created` | Evento de dominio. |
| `payable.payment.applied` | Evento de dominio. |
| `practice.client.onboarded` | Evento de dominio. |
| `practice.engagement.created` | Evento de dominio. |
| `purchase.order.approved` | Evento de dominio. |
| `purchase.request.created` | Evento de dominio. |
| `receivable.created` | Evento de dominio. |
| `receivable.payment.applied` | Evento de dominio. |
| `report.run.completed` | Evento de dominio. |
| `sales.document.issued` | Evento de dominio. |

## 6. Errores tipados

`VALIDATION_ERROR`, `TENANT_SCOPE_DENIED`, `DUPLICATE_IDEMPOTENCY_KEY`, `SOURCE_NOT_VERIFIED`, `MISSING_EVIDENCE`, `STALE_PROFILE`, `RULE_NOT_APPLICABLE`, `RULE_NOT_ACTIVE`, `CHECKPOINT_BLOCKED`, `AUTHORITY_REQUIRED`, `SOD_CONFLICT`, `PERIOD_CLOSED`, `JOURNAL_UNBALANCED`, `EXTERNAL_PROVIDER_UNAVAILABLE`, `EXTERNAL_STATUS_UNKNOWN`, `STALE_DECISION`, `RECONCILIATION_MISMATCH`.

## 7. Idempotencia y consistencia

- Scope de idempotencia: organización + entidad + actor/cliente + endpoint/acción + key.
- Inbox conserva `(provider, external_event_id)` y el hash del payload antes de aplicar el efecto.
- Outbox se escribe en la misma transacción que el cambio de negocio.
- Reintentos son seguros; la DLQ conserva motivo, intento y referencias.
- Reproceso mantiene el evento original y genera nueva ejecución correlacionada.

## 8. Compatibilidad

Cambios incompatibles incrementan versión mayor. Cambios aditivos compatibles incrementan menor; correcciones compatibles incrementan patch. No liberar si un consumidor crítico no pasa su suite. OpenAPI y módulo se versionan conjuntamente.

**Nota:** los endpoints de este documento describen NODALTRA. No implican que SAT, IMSS, INFONAVIT o bancos expongan APIs equivalentes. Cada adaptador se limita a servicios oficiales, autorizados o importación/exportación formal.
