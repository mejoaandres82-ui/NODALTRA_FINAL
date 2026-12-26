import os,csv,yaml,json,collections,textwrap
B=os.path.dirname(__file__)
def readcsv(p): return list(csv.DictReader(open(os.path.join(B,p),encoding='utf-8-sig',newline='')))
tasks=readcsv('task_catalog.csv'); controls=readcsv('control_matrix.csv'); modules=readcsv('module_catalog.csv'); dd=readcsv('schemas/data_dictionary.csv'); tests=readcsv('tests/acceptance_scenarios.csv'); sources=readcsv('regulatory_sources.csv')
contracts=yaml.safe_load(open(os.path.join(B,'contracts/module-contracts.yaml'),encoding='utf-8'))['contracts']
api=yaml.safe_load(open(os.path.join(B,'contracts/openapi.yaml'),encoding='utf-8'))
events=yaml.safe_load(open(os.path.join(B,'contracts/event-types.yaml'),encoding='utf-8'))['event_types']
tables=collections.defaultdict(list)
for r in dd: tables[r['schema']+'.'+r['table']].append(r)
columns=sum(1 for r in dd if r['sql_type']!='constraint')
constraints=sum(1 for r in dd if r['sql_type']=='constraint')

# Data model reference
lines=['# NODALTRA Accounting OS — diccionario y modelo de datos','',f'**Versión:** 1.0.0-draft  ',f'**Cobertura:** {len(tables)} tablas, {columns} columnas y {constraints} constraints declaradas en `schemas/data_dictionary.csv`.','',
'El CSV es la fuente canónica de campos y tipos; las migraciones se generan a partir de él. Los nombres y contratos siguen en estado `draft` hasta validar con el equipo contable, DBA y responsables normativos.','',
'## 1. Convenciones de datos','',
'- UUID como identificador interno y relaciones explícitas mediante foreign keys.','- `organization_id` delimita tenant; en tablas de operación se acompaña de `legal_entity_id` cuando la operación pertenece a una persona moral o entidad fiscal concreta.','- Importes con `numeric(20,6)`; no usar `float`/`double precision` para dinero.','- Fechas de negocio (`date`) separadas de timestamps de eventos (`timestamptz`).','- Estados se modelan mediante strings restringidas por CHECK/contratos, y se versionan los workflows.','- JSONB se reserva para snapshots, payloads de reglas y atributos variables controlados por JSON Schema; no sustituye columnas relacionales de campos críticos.','- Los datos personales se minimizan, segregan por propósito y tienen retención/expurgo configurados.','',
'## 2. Semántica contable','',
'En `accounting.journal_lines`, `debit` y `credit` son importes en moneda funcional/base de la entidad y son los importes que equilibran el libro. `currency_code` identifica esa moneda. Para operaciones en otra moneda se conservan `transaction_currency_code`, `transaction_debit`, `transaction_credit`, `exchange_rate`, `exchange_rate_source` y `exchange_rate_date`. La tasa se versiona y la conversión debe poder reproducirse.','',
'El asiento contabilizado es inmutable. Una corrección crea reversión o asiento correctivo vinculado al original; no se edita el histórico. La contabilización requiere mínimo dos líneas, suma exacta de debe y haber, moneda funcional consistente, periodo abierto, workflow y checkpoints requeridos.','',
'## 3. Esquemas y cobertura','']
for schema in sorted(set(t.split('.')[0] for t in tables)):
    names=sorted(t.split('.')[1] for t in tables if t.startswith(schema+'.'))
    lines.append(f'- **`{schema}`** ({len(names)} tablas): '+', '.join(f'`{n}`' for n in names)+'.')
lines += ['', '## 4. Tablas por diccionario','', '| Esquema.tabla | Campos | Propósito |','|---|---:|---|']
for t,rs in sorted(tables.items()):
    fields=[r for r in rs if r['sql_type']!='constraint']
    purpose=next((r['purpose'] for r in rs if r['purpose']), '')
    lines.append(f'| `{t}` | {len(fields)} | {purpose} |')
lines += ['', '## 5. Relaciones y restricciones principales','',
'- Cada tabla con `organization_id` recibe un índice único compuesto `(organization_id,id)` para permitir foreign keys dentro del tenant.',
'- Las foreign keys entre tablas tenant-scoped se generan como referencias compuestas `(organization_id, referenced_id)` para evitar relaciones cruzadas entre organizaciones.',
'- Catálogos críticos (cuentas, proveedores/clientes, empleados, activos, reglas, presupuestos) requieren unicidad dentro del ámbito apropiado.',
'- `idempotency_key` se aplica a comandos que pueden crear efectos económicos; eventos externos también usan inbox/deduplicación.',
'- RLS está habilitado y forzado en todas las tablas con `organization_id`; ausencia de contexto produce cero filas.',
'- Las tablas con PII deben tener políticas adicionales por rol/propósito a nivel de servicio; RLS por organización no sustituye el control por persona/función.',
'- Las restricciones CHECK generadas desde el CSV son una primera barrera. Reglas multi-fila (por ejemplo, cuadre de pólizas) se implementan en funciones/servicios transaccionales y pruebas.',
'', '## 6. Registro central de decisión y configuración','',
'Cada ejecución conserva `configuration_snapshot`, `rule_snapshot`, `source_snapshot_hash`, `trace_id`, actor, fecha y evidencia. Las tablas `governance.*` administran definiciones y versiones normativas; `controls.*` gestiona definiciones/ejecuciones de checkpoints; `config.*` contiene políticas contables y configuraciones por entidad; `decision.*` conserva decisiones profesionales y sus snapshots.',
'', '## 7. Migraciones','',
'- `migrations/0001_full_schema.sql`: baseline de 108 tablas, llaves, índices, RLS y triggers iniciales de libro mayor.',
'- `migrations/0002_controlled_posting_and_privileges.sql`: funciones de aprobación/posting con membership, vigencia de política, SoD, checkpoints, Decision Workbench snapshot y revocación de ejecución pública.',
'- `deployment/Database_Roles_and_Deployment.md`: límite de confianza, contexto de sesión local y plantilla de roles.',
'', '**Limitación:** las migraciones se han validado estáticamente en este paquete, pero no se han ejecutado en un servidor PostgreSQL real. Se necesita staging con versión PostgreSQL elegida y pruebas de restore/RLS antes de producción.','']
open(os.path.join(B,'Technical_Data_Model.md'),'w',encoding='utf-8').write('\n'.join(lines))

# API guide
lines=['# NODALTRA Accounting OS — contratos de API y eventos','',f'**OpenAPI:** 3.1.0-draft · **Rutas:** {len(api["paths"])} · **Eventos catalogados:** {len(events)} · **Contratos de módulos:** {len(contracts)}.','',
'`contracts/openapi.yaml` es el contrato HTTP de referencia. `contracts/module-contracts.yaml` define cada módulo, sus rutas, dominios, entradas/salidas, invariantes, checkpoints, eventos y pruebas. `contracts/*.schema.json` contiene esquemas JSON para tareas, controles, decisiones, reglas, eventos y asientos.','',
'## 1. Reglas transversales de API','',
'- Bearer token autenticado; la entidad/organización se resuelve en el backend, no se confía en un `organization_id` enviado por el cliente.',
'- Toda operación con posible efecto económico exige `Idempotency-Key` y `trace_id`.',
'- Los comandos de entrada contienen `legalEntityId`, referencias de fuente, versión esperada y payload tipado.',
'- Las respuestas distinguen `accepted`, `awaiting_information`, `review`, `blocked`, `completed`, `pending_confirmation` y `failed`.',
'- Un timeout de banco/autoridad no se convierte en éxito: el estado debe ser `external_status_unknown` o `pending_confirmation` hasta recibir evidencia verificable.',
'- El cliente nunca recibe SQL, secretos, credenciales SAT/banco ni PII no necesaria.',
'', '## 2. Endpoints agrupados por módulo','', '| Módulo | Rutas |','|---|---|']
for c in contracts:
    lines.append(f"| {c['module_key']} — {c['name']} | "+'<br>'.join('`'+x+'`' for x in c.get('api_routes',[]))+' |')
lines += ['', '## 3. Envelope de comando','', 'Cada comando incluye `request_id`, `trace_id`, `idempotency_key`, contexto del actor, referencias de origen, snapshot de configuración/reglas, fecha de evento y payload. El tenant se deriva de la sesión autenticada.','',
'## 4. Eventos','', 'Los eventos usan entrega al menos una vez. Por ello, cada consumidor implementa Inbox/Deduplication y los productores usan Transactional Outbox; no se asume exactly-once. Cada evento incluye `event_id`, `event_type`, `schema_version`, `occurred_at`, organización/entidad, agregado, `trace_id`, `correlation_id`, idempotency key, fuente, payload y refs de evidencia. PII directa se sustituye por referencias seguras cuando sea suficiente.','',
'## 5. Error envelope','',
'Errores tipados: `VALIDATION_ERROR`, `TENANT_SCOPE_DENIED`, `DUPLICATE_IDEMPOTENCY_KEY`, `SOURCE_NOT_VERIFIED`, `MISSING_EVIDENCE`, `STALE_PROFILE`, `RULE_NOT_APPLICABLE`, `RULE_NOT_ACTIVE`, `CHECKPOINT_BLOCKED`, `AUTHORITY_REQUIRED`, `SOD_CONFLICT`, `PERIOD_CLOSED`, `JOURNAL_UNBALANCED`, `EXTERNAL_PROVIDER_UNAVAILABLE`, `EXTERNAL_STATUS_UNKNOWN`, `STALE_DECISION`, `RECONCILIATION_MISMATCH`.','',
'## 6. Compatibilidad','',
'Cambios incompatibles incrementan versión mayor de contrato. Cambios aditivos compatibles incrementan versión menor; correcciones compatibles incrementan patch. Ningún contrato se libera si una suite consumidora crítica no pasa.','',
'**Nota:** los endpoints son APIs internas proyectadas de NODALTRA, no una afirmación de que SAT, IMSS o bancos ofrezcan esas mismas APIs. Cada adaptador externo se limita a servicios oficiales o mecanismos de archivo/portal permitidos.','']
open(os.path.join(B,'API_Event_Contract_Guide.md'),'w',encoding='utf-8').write('\n'.join(lines))

# Acceptance and release guide
lines=['# NODALTRA Accounting OS — estrategia de pruebas y gates de release','',f'**Escenarios catalogados:** {len(tests)} ({len([x for x in tests if x.get("task_id")])} pruebas por tarea, {len([x for x in tests if x.get("control_id")])} pruebas por control y {len([x for x in tests if not x.get("task_id") and not x.get("control_id")])} escenarios transversales).','',
'## 1. Trazabilidad obligatoria','',
'Cada tarea de `task_catalog.csv` tiene `task_id`, `module_id`, entradas, automatización, salida, controles, responsable, modo de automatización, gate humano, interfaz, frecuencia, linaje y `acceptance_test_id`. Cada control de `control_matrix.csv` tiene causa raíz, prevención, detección, corrección, responsable, severidad, módulo, evidencia y `automated_test_id`. Las claves de prueba se resuelven en `tests/acceptance_scenarios.csv`.','',
'## 2. Pirámide de pruebas','',
'- Unitarias: aritmética, reglas, mapeos y normalizadores.',
'- Contrato: JSON Schema/OpenAPI, compatibilidad de módulos y eventos.',
'- Integración: PostgreSQL, RLS, APIs externas simuladas, outbox/inbox, almacenamiento documental.',
'- Workflow: rutas completas, autorizaciones, datos pendientes, escalamiento y excepciones.',
'- Contables: partida doble, auxiliares, monedas, periodos, cierres y reversas.',
'- Seguridad: tenant isolation, permisos, SoD, secretos, prompt injection, exportaciones y restore.',
'- E2E: flujos compra-a-pago, venta-a-cobro, intake-a-posting, nómina, impuestos y cierre.',
'', '## 3. Gates de release','',
'1. Todos los tests release-blocking de módulo pasan.',
'2. No existen referencias de tarea a módulo/control/test ausentes.',
'3. Todas las tablas con `organization_id` tienen RLS habilitado y forzado.',
'4. Pruebas con dos tenants no muestran lectura/escritura cruzada.',
'5. Posting rechaza pólizas descuadradas, periodos cerrados, checklists faltantes, workflow incompleto, decisión profesional obsoleta y actor sin membership.',
'6. Cada integración externa tiene idempotencia, timeout controlado, retry y DLQ.',
'7. Un pago de estado desconocido no se marca pagado.',
'8. Las reglas activas tienen fuente, localizador, fecha de publicación, vigencia, revisión, pruebas y aprobación.',
'9. Backups restaurados y RTO/RPO aprobados para el entorno.',
'10. Revisión contable, fiscal, legal, seguridad y DBA firmada.',
'', '## 4. Pruebas adversariales mínimas','',
'- CFDI duplicado, cancelado, sustituido, mal formado o de otra entidad.',
'- Factura con importes extraídos incorrectamente, PDF/ XML divergente o UUID no verificable.',
'- Proveedor duplicado, RFC inconsistente o cuenta bancaria cambiada.',
'- Recepción parcial, factura parcial, devolución y nota de crédito.',
'- Transferencia bancaria duplicada, no identificada, entre cuentas propias o con estatus incierto.',
'- Dos workers procesan el mismo evento; el efecto financiero ocurre una sola vez.',
'- Un usuario intenta autoaprobar o publicar en entidad ajena.',
'- Se modifica la evidencia después de crear un Decision Dossier; la decisión queda stale.',
'- Regla publicada pero con vigencia futura; no se ejecuta antes de la fecha efectiva.',
'- Cambio de regla fiscal rompe resultados históricos; se activa la regresión y no se reescribe la historia.',
'- Error en medio de posting; la transacción completa rollback.',
'- Restore de backup conserva documentos, hashes, relaciones y audit trail.',
'', '## 5. Estado de esta suite','',
'Los escenarios están especificados, no todos ejecutados. La generación estática y la coherencia de referencias se verifican en `VALIDATION_REPORT.md`. La migración PostgreSQL no se ejecutó en este entorno; por tanto no se declara certificación DB/E2E.','']
open(os.path.join(B,'Acceptance_Testing_and_Release_Gates.md'),'w',encoding='utf-8').write('\n'.join(lines))

# Create role matrix (schema-level policy, not blanket grants)
roles=['nodaltra_api_runtime','nodaltra_worker_runtime','nodaltra_posting_executor','nodaltra_auditor_readonly','nodaltra_reporting_readonly']
policies={
'nodaltra_api_runtime':'SELECT scoped; writes only through reviewed service commands/procedures; no blanket DML',
'nodaltra_worker_runtime':'SELECT scoped; only module-specific queue/workflow writes; no approval or posting authority',
'nodaltra_posting_executor':'EXECUTE only controlled approve/post functions; no direct table DML',
'nodaltra_auditor_readonly':'SELECT scoped audit evidence; no DML; sensitive fields require purpose-based authorization',
'nodaltra_reporting_readonly':'SELECT only approved views/materializations; no raw PII tables or DML'}
rows=[]
for schema in sorted(set(x['schema'] for x in dd)):
 for role in roles:
  rows.append({'schema':schema,'role':role,'access_profile':policies[role],'default_dml':'DENY','row_scope':'RLS by organization; additional action/role checks in service layer','implementation_status':'POLICY_DRAFT'})
with open(os.path.join(B,'deployment/privilege_profile_matrix.csv'),'w',encoding='utf-8-sig',newline='') as f:
 w=csv.DictWriter(f,fieldnames=list(rows[0].keys()));w.writeheader();w.writerows(rows)
print('docs generated')
