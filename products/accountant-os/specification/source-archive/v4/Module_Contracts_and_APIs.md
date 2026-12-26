# Contratos de módulos, APIs y eventos — NODALTRA Accounting OS

## 1. Contrato común de módulo

Cada módulo publica un contrato semántico versionado con `module_key`, `version`, propósito, dominio, entradas/salidas, dependencias, invariantes, propietario responsable, checkpoints, gates humanos, rutas API, dominios de datos, eventos publicados/consumidos, IDs de pruebas por tarea/control y estado de release.

Cambios incompatibles incrementan versión mayor; cambios aditivos compatibles incrementan menor; correcciones compatibles incrementan patch. Ningún módulo se libera si un contrato consumidor crítico no está validado.

## 2. Contrato de entrada común

Toda orden que pueda cambiar datos o producir efectos incluye:

```json
{
  "request_id": "uuid",
  "trace_id": "uuid",
  "correlation_id": "uuid",
  "idempotency_key": "string",
  "legal_entity_id": "uuid",
  "actor": {"type": "user|participant|service", "id": "uuid", "roles": []},
  "source_refs": [{"type": "document|api_event|transaction|profile", "id": "uuid", "version": "string"}],
  "configuration_snapshot_id": "uuid",
  "rule_snapshot_ids": ["uuid"],
  "occurred_at": "RFC3339 timestamp",
  "payload": {}
}
```

El `organization_id` se deriva de sesión y membership en backend; el cliente no selecciona el tenant libremente.

## 3. Contrato de salida común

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

## 4. Contrato de error

Errores tipados: `VALIDATION_ERROR`, `TENANT_SCOPE_DENIED`, `DUPLICATE_IDEMPOTENCY_KEY`, `SOURCE_NOT_VERIFIED`, `MISSING_EVIDENCE`, `STALE_PROFILE`, `RULE_NOT_APPLICABLE`, `RULE_NOT_ACTIVE`, `CHECKPOINT_BLOCKED`, `AUTHORITY_REQUIRED`, `SOD_CONFLICT`, `PERIOD_CLOSED`, `JOURNAL_UNBALANCED`, `EXTERNAL_PROVIDER_UNAVAILABLE`, `EXTERNAL_STATUS_UNKNOWN`, `STALE_DECISION`, `RECONCILIATION_MISMATCH`.

Nunca convertir un error de proveedor externo en éxito implícito. Timeout de pago = `EXTERNAL_STATUS_UNKNOWN`, no `PAID`.

## 5. Fuente contractual de módulos

Los 28 contratos de módulo residen en `contracts/module-contracts.yaml`; su validez estructural se controla con `contracts/module-contract.schema.json`. Las 98 rutas están asignadas a módulos y documentadas en `API_Event_Contract_Guide.md`. La matriz de tareas, controles y pruebas permanece en los CSV de raíz.

## 6. Contrato de eventos

Todos los eventos siguen `contracts/event-envelope.schema.json`, con `event_id`, `event_type`, `schema_version`, `occurred_at`, scope de organización/entidad, agregado, `trace_id`, `correlation_id`, `idempotency_key`, fuente, payload y refs de evidencia. PII directa se sustituye por referencias seguras cuando sea suficiente.

## 7. Idempotencia, inbox/outbox y consistencia

- Cada comando con efecto financiero exige `Idempotency-Key` con scope por entidad y acción.
- Consumers registran proveedor/ID externo en inbox con clave única antes de aplicar efecto.
- La transacción de negocio escribe el outbox en la misma transacción SQL.
- Un consumidor puede recibir duplicados; idempotencia protege el efecto económico.
- Mensajes agotados van a DLQ y no se descartan silenciosamente.
- Reprocesamiento conserva el evento original, intento, error y actor.

## 8. Contrato de configuración

Toda configuración con efecto contable/fiscal/operativo tiene `configuration_key`, versión, tipo, esquema JSON, alcance de entidad, `effective_from/effective_to`, propietario, aprobador, fuente cuando es normativa, estado y pruebas. El snapshot se vincula a cálculo/transacción.

## 9. Contrato de decisión profesional

Una decisión del contador se vincula a `decision_case_id`, `snapshot_hash`, transaction, evidencia, reglas versionadas, resultados de checkpoints, impacto, alternativas, autoridad/SoD, motivo, aprobadores y timestamps. Si cambia el snapshot material, pasa a `STALE`. La IA no aprueba ni ejecuta actos reservados; el motor de ejecución aplica la decisión válida y registra la verificación posterior.
