from pathlib import Path
import yaml
B=Path('/mnt/data/NODALTRA_Accounting_OS_Blueprint_v2')
mods=yaml.safe_load(open(B/'contracts/module-contracts.yaml',encoding='utf-8'))['contracts']
api=yaml.safe_load(open(B/'contracts/openapi.yaml',encoding='utf-8'))
events=yaml.safe_load(open(B/'contracts/event-types.yaml',encoding='utf-8'))['event_types']
lines=[]
for c in mods:
    routes='; '.join('`'+p+'`' for p in c.get('api_routes',[]))
    lines.append(f"| {c['module_key']} — {c['name']} | {routes} |")
api_doc=f'''# NODALTRA Accounting OS — contratos de API y eventos

**OpenAPI:** 3.1.0 · **Rutas:** {len(api['paths'])} · **Eventos catalogados:** {len(events)} · **Contratos de módulo:** {len(mods)}.  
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
{chr(10).join(lines)}

Cada una de las {len(api['paths'])} rutas se asigna a exactamente un módulo. Los paths de esta tabla son internos de NODALTRA; no se deben confundir con APIs públicas de autoridades o bancos.

## 3. Envelope común de comandos

```json
{{
  "request_id": "uuid",
  "trace_id": "uuid",
  "correlation_id": "uuid",
  "idempotency_key": "string",
  "legal_entity_id": "uuid",
  "actor": {{"type": "user|participant|service", "id": "uuid"}},
  "source_refs": [{{"type": "document|api_event|transaction|profile", "id": "uuid", "version": "string"}}],
  "configuration_snapshot_id": "uuid",
  "rule_snapshot_ids": ["uuid"],
  "occurred_at": "RFC3339 timestamp",
  "payload": {{}}
}}
```

`organization_id` no se acepta como autoridad del cliente. El gateway lo resuelve desde la sesión/credencial y verifica pertenencia a la entidad.

## 4. Envelope de salida

```json
{{
  "request_id": "uuid",
  "trace_id": "uuid",
  "status": "accepted|completed|awaiting_information|review|blocked|failed|pending_confirmation",
  "resource_ref": {{"type": "transaction", "id": "uuid"}},
  "checkpoint_summary": {{"pass": 0, "warn": 0, "review": 0, "block": 0}},
  "required_actions": [],
  "evidence_refs": [],
  "rule_versions": [],
  "errors": []
}}
```

## 5. Eventos

Cada evento sigue `contracts/event-envelope.schema.json` e incluye `event_id`, `event_type`, `schema_version`, `occurred_at`, scope de organización/entidad, agregado, `trace_id`, `correlation_id`, idempotency key, fuente, payload y referencias de evidencia. Evitar replicar PII cuando baste una referencia segura.

### Tipos registrados

| Evento | Uso |
|---|---|
{chr(10).join('| `'+e['event_type']+'` | '+str(e.get('description',e.get('purpose','Evento de dominio.'))).replace('|','\\|')+' |' for e in events)}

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
'''
(B/'API_Event_Contract_Guide.md').write_text(api_doc,encoding='utf-8')

module_doc='''# Contratos de módulos, APIs y eventos — NODALTRA Accounting OS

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

Los 26 contratos de módulo residen en `contracts/module-contracts.yaml`; su validez estructural se controla con `contracts/module-contract.schema.json`. Las 73 rutas están asignadas a módulos y documentadas en `API_Event_Contract_Guide.md`. La matriz de tareas, controles y pruebas permanece en los CSV de raíz.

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
'''
(B/'Module_Contracts_and_APIs.md').write_text(module_doc,encoding='utf-8')
print('refreshed docs',len(api['paths']),len(events),len(mods))
