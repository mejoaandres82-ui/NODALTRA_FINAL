# NODALTRA Accounting OS — diccionario y modelo de datos

**Versión:** 1.0.0-draft  
**Cobertura:** 108 tablas, 1324 columnas y 6 constraints declaradas en `schemas/data_dictionary.csv`.

El CSV es la fuente canónica de campos y tipos; las migraciones se generan a partir de él. Los nombres y contratos siguen en estado `draft` hasta validar con el equipo contable, DBA y responsables normativos.

## 1. Convenciones de datos

- UUID como identificador interno y relaciones explícitas mediante foreign keys.
- `organization_id` delimita tenant; en tablas de operación se acompaña de `legal_entity_id` cuando la operación pertenece a una persona moral o entidad fiscal concreta.
- Importes con `numeric(20,6)`; no usar `float`/`double precision` para dinero.
- Fechas de negocio (`date`) separadas de timestamps de eventos (`timestamptz`).
- Estados se modelan mediante strings restringidas por CHECK/contratos, y se versionan los workflows.
- JSONB se reserva para snapshots, payloads de reglas y atributos variables controlados por JSON Schema; no sustituye columnas relacionales de campos críticos.
- Los datos personales se minimizan, segregan por propósito y tienen retención/expurgo configurados.

## 2. Semántica contable

En `accounting.journal_lines`, `debit` y `credit` son importes en moneda funcional/base de la entidad y son los importes que equilibran el libro. `currency_code` identifica esa moneda. Para operaciones en otra moneda se conservan `transaction_currency_code`, `transaction_debit`, `transaction_credit`, `exchange_rate`, `exchange_rate_source` y `exchange_rate_date`. La tasa se versiona y la conversión debe poder reproducirse.

El asiento contabilizado es inmutable. Una corrección crea reversión o asiento correctivo vinculado al original; no se edita el histórico. La contabilización requiere mínimo dos líneas, suma exacta de debe y haber, moneda funcional consistente, periodo abierto, workflow y checkpoints requeridos.

## 3. Esquemas y cobertura

- **`accounting`** (5 tablas): `chart_accounts`, `journal_entries`, `journal_lines`, `journal_reversals`, `subledger_balances`.
- **`assets`** (2 tablas): `depreciation_runs`, `fixed_assets`.
- **`audit`** (3 tablas): `audit_events`, `audit_findings`, `decision_audit_snapshots`.
- **`budget`** (3 tablas): `budget_commitments`, `budget_lines`, `budgets`.
- **`close`** (2 tablas): `close_checklist_items`, `close_runs`.
- **`config`** (5 tablas): `accounting_periods`, `accounting_policies`, `dimensions`, `fiscal_profiles`, `module_configurations`.
- **`controls`** (6 tablas): `checkpoint_definitions`, `control_definitions`, `corrective_actions`, `exceptions`, `rule_versions`, `validation_runs`.
- **`decision`** (5 tablas): `decision_approvals`, `decision_cases`, `decision_comments`, `decision_events`, `decision_evidence_refs`.
- **`documents`** (4 tablas): `document_extractions`, `document_relations`, `document_storage_objects`, `documents`.
- **`expenses`** (1 tablas): `expense_reports`.
- **`governance`** (6 tablas): `authority_sources`, `module_contract_tests`, `module_contracts`, `regulatory_change_cases`, `rule_definitions`, `rule_versions`.
- **`government`** (5 tablas): `budget_classifiers`, `budget_events`, `public_funds`, `public_programs`, `public_report_runs`.
- **`identity`** (5 tablas): `memberships`, `participant_profile_versions`, `participant_roles`, `participants`, `users`.
- **`intake`** (7 tablas): `data_requests`, `form_schemas`, `missing_requirements`, `participant_consents`, `participant_data_owners`, `submission_answers`, `submissions`.
- **`integrations`** (4 tablas): `external_connections`, `inbox_events`, `outbox_events`, `sync_cursors`.
- **`inventory`** (4 tablas): `inventory_cost_layers`, `items`, `stock_movements`, `warehouses`.
- **`master`** (1 tablas): `counterparties`.
- **`operations`** (3 tablas): `economic_events`, `transaction_lines`, `transactions`.
- **`payables`** (2 tablas): `payable_applications`, `payable_items`.
- **`payroll`** (5 tablas): `employees`, `payroll_incidents`, `payroll_items`, `payroll_runs`, `social_security_runs`.
- **`practice`** (4 tablas): `engagement_tasks`, `engagements`, `fee_schedules`, `practice_clients`.
- **`procurement`** (2 tablas): `purchase_document_lines`, `purchase_documents`.
- **`receivables`** (2 tablas): `receivable_applications`, `receivable_items`.
- **`reporting`** (2 tablas): `report_runs`, `report_schedules`.
- **`sales`** (2 tablas): `sales_document_lines`, `sales_documents`.
- **`tax`** (6 tablas): `authority_notices`, `cfdi_records`, `tax_calculation_runs`, `tax_period_obligations`, `tax_return_submissions`, `tax_workpapers`.
- **`tenancy`** (2 tablas): `legal_entities`, `organizations`.
- **`treasury`** (6 tablas): `bank_accounts`, `bank_statement_batches`, `bank_transactions`, `payment_confirmations`, `payment_orders`, `reconciliation_matches`.
- **`workflow`** (4 tablas): `approval_policies`, `approvals`, `workflow_cases`, `workflow_tasks`.

## 4. Tablas por diccionario

| Esquema.tabla | Campos | Propósito |
|---|---:|---|
| `accounting.chart_accounts` | 11 | Versioned chart of accounts |
| `accounting.journal_entries` | 19 | Journal headers |
| `accounting.journal_lines` | 18 | Journal detail lines |
| `accounting.journal_reversals` | 8 | Immutable reversal links |
| `accounting.subledger_balances` | 12 | Subledger snapshots and GL tie-out |
| `assets.depreciation_runs` | 13 | Effective-dated depreciation calculation batches |
| `assets.fixed_assets` | 12 | Fixed asset register |
| `audit.audit_events` | 12 | Append-only audit log |
| `audit.audit_findings` | 16 | Audit findings and remediation lifecycle |
| `audit.decision_audit_snapshots` | 8 | Immutable snapshots of data shown to decision maker |
| `budget.budget_commitments` | 12 | Budget commitments linked to procurement and contracts |
| `budget.budget_lines` | 11 | Budget allocation lines |
| `budget.budgets` | 12 | Budget headers and versions |
| `close.close_checklist_items` | 11 | Machine-evaluated period close requirements |
| `close.close_runs` | 12 | Period-end closing orchestration |
| `config.accounting_periods` | 10 | Accounting periods |
| `config.accounting_policies` | 14 | Versioned accounting policy catalog |
| `config.dimensions` | 12 | Cost centers, projects and analytic dimensions |
| `config.fiscal_profiles` | 14 | Effective-dated fiscal profile for each legal entity |
| `config.module_configurations` | 13 | Per-entity module settings |
| `controls.checkpoint_definitions` | 12 | Checkpoint contract and severity behavior |
| `controls.control_definitions` | 13 | Reusable internal and regulatory controls |
| `controls.corrective_actions` | 13 | Corrective action and independent verification |
| `controls.exceptions` | 13 | Issues requiring remediation |
| `controls.rule_versions` | 13 | Versioned executable rules |
| `controls.validation_runs` | 9 | Checkpoint evaluation runs |
| `decision.decision_approvals` | 11 | Approval chain for high-impact decisions |
| `decision.decision_cases` | 27 | Human decision packages with evidence and impact |
| `decision.decision_comments` | 9 | Comments and requests for clarification |
| `decision.decision_events` | 9 | Immutable history of decision changes |
| `decision.decision_evidence_refs` | 10 | Evidence references attached to a decision case |
| `documents.document_extractions` | 10 | Versioned extraction result |
| `documents.document_relations` | 8 | Relationships between documents and business records |
| `documents.document_storage_objects` | 13 | Immutable object storage references |
| `documents.documents` | 15 | Document metadata and evidence anchor |
| `expenses.expense_reports` | 15 | Employee expense and reimbursement reports |
| `governance.authority_sources` | 17 | Official and licensed source registry |
| `governance.module_contract_tests` | 12 | Acceptance suites assigned to module contract versions |
| `governance.module_contracts` | 14 | Versioned module interface and invariant contracts |
| `governance.regulatory_change_cases` | 12 | Normative change management |
| `governance.rule_definitions` | 10 | Logical regulatory or internal rule identity |
| `governance.rule_versions` | 21 | Immutable executable rule versions |
| `government.budget_classifiers` | 12 | CONAC-compatible budget classification dimensions |
| `government.budget_events` | 15 | Public budget moment events |
| `government.public_funds` | 11 | Public fund/source classification |
| `government.public_programs` | 11 | Public budget programs and projects |
| `government.public_report_runs` | 11 | Public financial/budget report generation |
| `identity.memberships` | 7 | User membership in an organization |
| `identity.participant_profile_versions` | 12 | Versioned participant data |
| `identity.participant_roles` | 10 | Scoped participant roles |
| `identity.participants` | 9 | External/internal actors using intake |
| `identity.users` | 7 | Authenticated platform users |
| `intake.data_requests` | 11 | Missing-data requests assigned to an owner |
| `intake.form_schemas` | 10 | Versioned dynamic form schemas |
| `intake.missing_requirements` | 13 | Missing data/evidence requirements |
| `intake.participant_consents` | 12 | Purpose, notice and consent records |
| `intake.participant_data_owners` | 10 | Ownership matrix for requested data |
| `intake.submission_answers` | 13 | Structured responses to dynamic forms |
| `intake.submissions` | 9 | Participant submissions |
| `integrations.external_connections` | 11 | External connection metadata and scopes |
| `integrations.inbox_events` | 8 | Inbound integration deduplication |
| `integrations.outbox_events` | 9 | Transactional outbox for reliable event publication |
| `integrations.sync_cursors` | 10 | Provider sync cursor and checkpoint |
| `inventory.inventory_cost_layers` | 13 | Cost layers for configured inventory valuation |
| `inventory.items` | 11 | Inventory and service item master |
| `inventory.stock_movements` | 11 | Inventory movements |
| `inventory.warehouses` | 9 | Warehouse and storage locations |
| `master.counterparties` | 9 | Customers, suppliers and other counterparties |
| `operations.economic_events` | 11 | Underlying economic facts |
| `operations.transaction_lines` | 18 | Line-level transaction amounts and quantities |
| `operations.transactions` | 14 | Workflow-ready business/accounting transactions |
| `payables.payable_applications` | 11 | Apply payments/credit notes to AP open items |
| `payables.payable_items` | 12 | Supplier open items and payment allocations |
| `payroll.employees` | 12 | Employment master and effective-dated profile |
| `payroll.payroll_incidents` | 13 | Absence, overtime and other payroll inputs |
| `payroll.payroll_items` | 9 | Per-employee payroll components |
| `payroll.payroll_runs` | 11 | Payroll execution batch |
| `payroll.social_security_runs` | 14 | Social security and housing contribution runs |
| `practice.engagement_tasks` | 12 | Per-client recurring accounting jobs |
| `practice.engagements` | 14 | Engagement scope, service and responsibility |
| `practice.fee_schedules` | 12 | Fee and recurring billing configuration |
| `practice.practice_clients` | 11 | Client registry for accounting practices |
| `procurement.purchase_document_lines` | 15 | Line items for requests, orders, receipts and invoices |
| `procurement.purchase_documents` | 15 | Purchase requests, orders, receipts and invoice matching |
| `receivables.receivable_applications` | 11 | Apply receipts/credit notes to AR open items |
| `receivables.receivable_items` | 12 | Customer open items and applications |
| `reporting.report_runs` | 12 | Versioned report generation |
| `reporting.report_schedules` | 12 | Scheduled report generation and distribution |
| `sales.sales_document_lines` | 15 | Line items for sales documents |
| `sales.sales_documents` | 16 | Sales orders, invoices and credit notes |
| `tax.authority_notices` | 14 | Tax mailbox notices and response workflow |
| `tax.cfdi_records` | 21 | Normalized CFDI records and status history |
| `tax.tax_calculation_runs` | 11 | Reproducible tax calculations |
| `tax.tax_period_obligations` | 13 | Obligation calendar by entity and period |
| `tax.tax_return_submissions` | 14 | Prepared/submitted returns and official acknowledgments |
| `tax.tax_workpapers` | 13 | Reproducible tax calculation workpapers |
| `tenancy.legal_entities` | 14 | Tax/accounting entities |
| `tenancy.organizations` | 8 | Tenant/account owning data |
| `treasury.bank_accounts` | 9 | Bank account registry |
| `treasury.bank_statement_batches` | 14 | Imported bank statement batches |
| `treasury.bank_transactions` | 12 | Imported bank movements |
| `treasury.payment_confirmations` | 12 | External payment confirmation and status evidence |
| `treasury.payment_orders` | 14 | Controlled payment preparation and release |
| `treasury.reconciliation_matches` | 10 | Links bank movement to business record |
| `workflow.approval_policies` | 13 | Versioned authority and segregation matrix |
| `workflow.approvals` | 9 | Approval decisions with separation-of-duties proof |
| `workflow.workflow_cases` | 18 | Workflow instance per business process |
| `workflow.workflow_tasks` | 13 | Individual durable workflow tasks |

## 5. Relaciones y restricciones principales

- Cada tabla con `organization_id` recibe un índice único compuesto `(organization_id,id)` para permitir foreign keys dentro del tenant.
- Las foreign keys entre tablas tenant-scoped se generan como referencias compuestas `(organization_id, referenced_id)` para evitar relaciones cruzadas entre organizaciones.
- Catálogos críticos (cuentas, proveedores/clientes, empleados, activos, reglas, presupuestos) requieren unicidad dentro del ámbito apropiado.
- `idempotency_key` se aplica a comandos que pueden crear efectos económicos; eventos externos también usan inbox/deduplicación.
- RLS está habilitado y forzado en todas las tablas con `organization_id`; ausencia de contexto produce cero filas.
- Las tablas con PII deben tener políticas adicionales por rol/propósito a nivel de servicio; RLS por organización no sustituye el control por persona/función.
- Las restricciones CHECK generadas desde el CSV son una primera barrera. Reglas multi-fila (por ejemplo, cuadre de pólizas) se implementan en funciones/servicios transaccionales y pruebas.

## 6. Registro central de decisión y configuración

Cada ejecución conserva `configuration_snapshot`, `rule_snapshot`, `source_snapshot_hash`, `trace_id`, actor, fecha y evidencia. Las tablas `governance.*` administran definiciones y versiones normativas; `controls.*` gestiona definiciones/ejecuciones de checkpoints; `config.*` contiene políticas contables y configuraciones por entidad; `decision.*` conserva decisiones profesionales y sus snapshots.

## 7. Migraciones

- `migrations/0001_full_schema.sql`: baseline de 108 tablas, llaves, índices, RLS y triggers iniciales de libro mayor.
- `migrations/0002_controlled_posting_and_privileges.sql`: funciones de aprobación/posting con membership, vigencia de política, SoD, checkpoints, Decision Workbench snapshot y revocación de ejecución pública.
- `deployment/Database_Roles_and_Deployment.md`: límite de confianza, contexto de sesión local y plantilla de roles.

**Limitación:** las migraciones se han validado estáticamente en este paquete, pero no se han ejecutado en un servidor PostgreSQL real. Se necesita staging con versión PostgreSQL elegida y pruebas de restore/RLS antes de producción.


## M27 data model

The `platform_update` schema is added in migration `0003_continuous_update_intelligence.sql`. It includes global source registry/observations/health/change catalog/component inventory and tenant-scoped coverage profiles, subscriptions, change cases, impact assessments, packages, test runs, approvals, deployments, effective-dated parameter versions and component pins. RLS applies to tenant-scoped tables. Global source registry mutation must be restricted to the trusted platform update service role; tenant-facing API roles must not write global sources.
