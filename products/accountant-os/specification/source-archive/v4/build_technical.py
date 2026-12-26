from pathlib import Path
import csv, json, shutil, zipfile, textwrap
B=Path('/mnt/data'); O=B/'NODALTRA_Accounting_OS_Blueprint_v2'
(O/'migrations').mkdir(exist_ok=True)
(O/'contracts').mkdir(exist_ok=True)
(O/'tests').mkdir(exist_ok=True)
(O/'schemas').mkdir(exist_ok=True)

# Field-level data dictionary: (schema, table, purpose, columns)
# Column tuple: name, SQL type, nullability, meaning, relation/constraint
D=[]
def table(schema, name, purpose, cols):
    for c in cols: D.append([schema,name,purpose,*c])
common=[('id','uuid','NOT NULL','Primary identifier','PK; gen_random_uuid()'),('organization_id','uuid','NOT NULL','Tenant boundary','FK tenancy.organizations(id); RLS'),('created_at','timestamptz','NOT NULL','Creation timestamp','DEFAULT now()'),('updated_at','timestamptz','NOT NULL','Last update timestamp','DEFAULT now()')]
table('tenancy','organizations','Tenant/account owning data',[
('id','uuid','NOT NULL','Organization identifier','PK'),('legal_name','text','NOT NULL','Registered or operating name',''),('slug','text','NOT NULL','Stable URL identifier','UNIQUE'),('status','text','NOT NULL','active, suspended, closed','CHECK'),('country_code','char(2)','NOT NULL','ISO country code','DEFAULT MX'),('timezone','text','NOT NULL','IANA timezone','DEFAULT America/Mexico_City'),('created_at','timestamptz','NOT NULL','Creation timestamp','DEFAULT now()'),('updated_at','timestamptz','NOT NULL','Update timestamp','DEFAULT now()')])
table('identity','users','Authenticated platform users',[
('id','uuid','NOT NULL','User ID','PK'),('email','citext','NOT NULL','Login/contact email','UNIQUE'),('display_name','text','NOT NULL','Display name',''),('auth_subject','text','NOT NULL','External identity-provider subject','UNIQUE'),('mfa_enrolled','boolean','NOT NULL','MFA enrollment state','DEFAULT false'),('status','text','NOT NULL','active, invited, disabled','CHECK'),('created_at','timestamptz','NOT NULL','Creation timestamp','DEFAULT now()')])
table('identity','memberships','User membership in an organization',[
('id','uuid','NOT NULL','Membership ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK tenancy.organizations; RLS'),('user_id','uuid','NOT NULL','User','FK identity.users'),('role_key','text','NOT NULL','Role identifier',''),('scopes','jsonb','NOT NULL','Entity and action scopes','DEFAULT {}'),('status','text','NOT NULL','invited, active, revoked','CHECK'),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()'),('UNIQUE(organization_id,user_id,role_key)','constraint','','Prevent duplicate role membership','UNIQUE')])
table('tenancy','legal_entities','Tax/accounting entities',[
('id','uuid','NOT NULL','Entity ID','PK'),('organization_id','uuid','NOT NULL','Owning tenant','FK; RLS'),('legal_name','text','NOT NULL','Registered name',''),('rfc','varchar(13)','NOT NULL','Mexican tax identifier',''),('entity_type','text','NOT NULL','individual, company, public_body','CHECK'),('tax_regime_code','text','NULL','Tax regime',''),('tax_postal_code','varchar(5)','NULL','Fiscal postal code',''),('country_code','char(2)','NOT NULL','Country','DEFAULT MX'),('functional_currency','char(3)','NOT NULL','Functional currency','DEFAULT MXN'),('accounting_framework','text','NOT NULL','NIF, IFRS, public_sector, other',''),('status','text','NOT NULL','active, inactive','CHECK'),('effective_from','date','NOT NULL','Profile effective date',''),('effective_to','date','NULL','Profile end date',''),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()'),('UNIQUE(organization_id,rfc)','constraint','','RFC unique within tenant','UNIQUE')])
table('config','accounting_periods','Accounting periods',[
('id','uuid','NOT NULL','Period ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('legal_entity_id','uuid','NOT NULL','Legal entity','FK tenancy.legal_entities'),('period_code','text','NOT NULL','e.g. 2026-12','UNIQUE per entity'),('starts_on','date','NOT NULL','First date inclusive',''),('ends_on','date','NOT NULL','Last date inclusive','CHECK ends_on >= starts_on'),('status','text','NOT NULL','open, soft_closed, closed','CHECK'),('closed_at','timestamptz','NULL','Close timestamp',''),('closed_by','uuid','NULL','Closing user','FK identity.users'),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()')])
table('master','counterparties','Customers, suppliers and other counterparties',[
('id','uuid','NOT NULL','Counterparty ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('legal_entity_id','uuid','NULL','Owning entity scope','FK tenancy.legal_entities'),('counterparty_type','text','NOT NULL','customer, supplier, employee, authority, other','CHECK'),('legal_name','text','NOT NULL','Legal/display name',''),('rfc','varchar(13)','NULL','Tax identifier',''),('email','citext','NULL','Contact email',''),('status','text','NOT NULL','active, blocked, archived','CHECK'),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()'),('UNIQUE(organization_id,counterparty_type,rfc)','constraint','','Scoped tax identity; allow null RFC','UNIQUE partial recommended')])
table('identity','participants','External/internal actors using intake',[
('id','uuid','NOT NULL','Participant ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('user_id','uuid','NULL','Linked authenticated user','FK identity.users'),('participant_type','text','NOT NULL','taxpayer, employee, supplier, department, other','CHECK'),('display_name','text','NOT NULL','Display name',''),('email','citext','NULL','Contact email',''),('phone_e164','varchar(20)','NULL','Phone in E.164 form',''),('status','text','NOT NULL','invited, active, blocked','CHECK'),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()')])
table('identity','participant_profile_versions','Versioned participant data',[
('id','uuid','NOT NULL','Profile version ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('participant_id','uuid','NOT NULL','Participant','FK identity.participants'),('profile_type','text','NOT NULL','tax, contact, bank, employment',''),('payload','jsonb','NOT NULL','Validated structured fields',''),('source_type','text','NOT NULL','official_source, document, user, integration',''),('source_document_id','uuid','NULL','Supporting document','FK documents.documents'),('effective_from','date','NOT NULL','Validity start',''),('effective_to','date','NULL','Validity end',''),('verification_status','text','NOT NULL','unverified, verified, rejected, expired','CHECK'),('confirmed_by','uuid','NULL','Confirming user/participant','FK identity.users'),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()')])
table('documents','documents','Document metadata and evidence anchor',[
('id','uuid','NOT NULL','Document ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('legal_entity_id','uuid','NULL','Entity context','FK tenancy.legal_entities'),('document_type','text','NOT NULL','invoice, receipt, contract, statement, evidence, other',''),('source_type','text','NOT NULL','upload, email, api, sat, scan, integration',''),('storage_key','text','NOT NULL','Object storage key',''),('mime_type','text','NOT NULL','Detected MIME type',''),('file_size_bytes','bigint','NOT NULL','File size','CHECK > 0'),('sha256','char(64)','NOT NULL','Content hash',''),('received_at','timestamptz','NOT NULL','Receipt timestamp','DEFAULT now()'),('document_date','date','NULL','Date appearing on document',''),('status','text','NOT NULL','quarantined, accepted, rejected, archived','CHECK'),('uploaded_by_participant_id','uuid','NULL','Uploader','FK identity.participants'),('metadata','jsonb','NOT NULL','Non-authoritative extraction metadata','DEFAULT {}'),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()')])
table('documents','document_extractions','Versioned extraction result',[
('id','uuid','NOT NULL','Extraction ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('document_id','uuid','NOT NULL','Source document','FK documents.documents'),('extractor','text','NOT NULL','xml_parser, OCR, model, manual',''),('extractor_version','text','NOT NULL','Version/model identifier',''),('payload','jsonb','NOT NULL','Extracted fields',''),('confidence_map','jsonb','NOT NULL','Field-level confidence/uncertainty',''),('review_status','text','NOT NULL','pending, accepted, corrected, rejected','CHECK'),('reviewed_by','uuid','NULL','Reviewer','FK identity.users'),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()')])
table('intake','form_schemas','Versioned dynamic form schemas',[
('id','uuid','NOT NULL','Form schema ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('form_key','text','NOT NULL','Stable form identifier',''),('version','integer','NOT NULL','Schema version','CHECK > 0'),('operation_type','text','NOT NULL','Operation triggering the form',''),('schema_json','jsonb','NOT NULL','Field definitions and conditional rules',''),('status','text','NOT NULL','draft, approved, retired','CHECK'),('approved_by','uuid','NULL','Approver','FK identity.users'),('effective_from','timestamptz','NULL','Activation timestamp',''),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()')])
table('intake','data_requests','Missing-data requests assigned to an owner',[
('id','uuid','NOT NULL','Request ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('legal_entity_id','uuid','NULL','Entity context','FK tenancy.legal_entities'),('participant_id','uuid','NOT NULL','Data owner','FK identity.participants'),('transaction_id','uuid','NULL','Related transaction','FK operations.transactions'),('requirement_code','text','NOT NULL','Missing field/document rule',''),('requested_payload','jsonb','NOT NULL','Requested information without excess data',''),('status','text','NOT NULL','open, sent, received, validated, expired, cancelled','CHECK'),('due_at','timestamptz','NULL','Due timestamp',''),('last_notified_at','timestamptz','NULL','Last notification',''),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()')])
table('intake','submissions','Participant submissions',[
('id','uuid','NOT NULL','Submission ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('form_schema_id','uuid','NOT NULL','Applied schema version','FK intake.form_schemas'),('participant_id','uuid','NOT NULL','Submitting actor','FK identity.participants'),('request_id','uuid','NULL','Original request','FK intake.data_requests'),('answers','jsonb','NOT NULL','Submitted answers',''),('status','text','NOT NULL','received, validating, accepted, rejected, needs_changes','CHECK'),('submitted_at','timestamptz','NOT NULL','Submission time','DEFAULT now()'),('validated_at','timestamptz','NULL','Validation time','')])
table('operations','economic_events','Underlying economic facts',[
('id','uuid','NOT NULL','Economic event ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('legal_entity_id','uuid','NOT NULL','Entity','FK tenancy.legal_entities'),('event_type','text','NOT NULL','sale, purchase, receipt, payment, payroll, adjustment, etc.',''),('occurred_at','timestamptz','NOT NULL','When event occurred',''),('counterparty_id','uuid','NULL','Counterparty','FK master.counterparties'),('description','text','NOT NULL','Economic context',''),('source_system','text','NOT NULL','input, POS, ERP, bank, SAT, manual',''),('source_reference','text','NULL','Source identifier',''),('status','text','NOT NULL','captured, validated, processed, disputed','CHECK'),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()')])
table('operations','transactions','Workflow-ready business/accounting transactions',[
('id','uuid','NOT NULL','Transaction ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('legal_entity_id','uuid','NOT NULL','Entity','FK tenancy.legal_entities'),('economic_event_id','uuid','NOT NULL','Underlying event','FK operations.economic_events'),('transaction_type','text','NOT NULL','purchase, sale, expense, payment, receipt, payroll, etc.',''),('transaction_number','text','NOT NULL','Human-readable reference','UNIQUE per entity'),('transaction_date','date','NOT NULL','Accounting/operating date as defined',''),('currency_code','char(3)','NOT NULL','ISO currency',''),('gross_amount','numeric(20,6)','NOT NULL','Gross amount in transaction currency','CHECK >= 0'),('status','text','NOT NULL','draft, validating, pending_approval, approved, posted, settled, blocked, cancelled','CHECK'),('idempotency_key','text','NOT NULL','Request/event idempotency key','UNIQUE per organization'),('config_snapshot','jsonb','NOT NULL','Configuration and version references',''),('created_by','uuid','NULL','Creator','FK identity.users'),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()')])
table('workflow','workflow_cases','Workflow instance per business process',[
('id','uuid','NOT NULL','Workflow ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('legal_entity_id','uuid','NULL','Entity context','FK tenancy.legal_entities'),('transaction_id','uuid','NULL','Related transaction','FK operations.transactions'),('workflow_type','text','NOT NULL','purchase, payment, intake, close, tax, etc.',''),('definition_version','text','NOT NULL','Immutable workflow definition version',''),('state','text','NOT NULL','Current state',''),('current_step','text','NULL','Current step key',''),('started_at','timestamptz','NOT NULL','Started','DEFAULT now()'),('completed_at','timestamptz','NULL','Completed','')])
table('workflow','approvals','Approval decisions with separation-of-duties proof',[
('id','uuid','NOT NULL','Approval ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('workflow_case_id','uuid','NOT NULL','Workflow','FK workflow.workflow_cases'),('step_key','text','NOT NULL','Approval step',''),('approver_user_id','uuid','NOT NULL','Approver','FK identity.users'),('decision','text','NOT NULL','approved, rejected, returned','CHECK'),('decision_reason','text','NULL','Reason/comment',''),('policy_version','text','NOT NULL','Approval policy version',''),('decided_at','timestamptz','NOT NULL','Decision time','DEFAULT now()')])
table('controls','rule_versions','Versioned executable rules',[
('id','uuid','NOT NULL','Rule version ID','PK'),('organization_id','uuid','NULL','Null means platform rule; otherwise tenant scoped','FK tenancy.organizations'),('rule_key','text','NOT NULL','Stable rule key',''),('version','integer','NOT NULL','Rule version',''),('domain','text','NOT NULL','tax, accounting, payroll, workflow, etc.',''),('jurisdiction','text','NOT NULL','MX federal, state, entity',''),('effective_from','date','NOT NULL','Start date',''),('effective_to','date','NULL','End date',''),('definition','jsonb','NOT NULL','Typed rule DSL; no arbitrary code',''),('source_reference','text','NOT NULL','Normative/contractual source',''),('status','text','NOT NULL','draft, tested, approved, active, retired','CHECK'),('approved_by','uuid','NULL','Approver','FK identity.users'),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()')])
table('controls','validation_runs','Checkpoint evaluation runs',[
('id','uuid','NOT NULL','Validation run ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('transaction_id','uuid','NULL','Transaction checked','FK operations.transactions'),('checkpoint_key','text','NOT NULL','Checkpoint ID',''),('rule_version_id','uuid','NULL','Rule applied','FK controls.rule_versions'),('status','text','NOT NULL','pass, warn, review, block, not_applicable','CHECK'),('severity','text','NOT NULL','info, low, medium, high, critical','CHECK'),('result_payload','jsonb','NOT NULL','Expected, observed, evidence references',''),('executed_at','timestamptz','NOT NULL','Evaluation time','DEFAULT now()')])
table('controls','exceptions','Issues requiring remediation',[
('id','uuid','NOT NULL','Exception ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('transaction_id','uuid','NULL','Related transaction','FK operations.transactions'),('validation_run_id','uuid','NULL','Origin validation','FK controls.validation_runs'),('exception_code','text','NOT NULL','Stable error/risk code',''),('severity','text','NOT NULL','low, medium, high, critical','CHECK'),('root_cause','text','NULL','Confirmed cause; distinguish suspected',''),('assigned_to','uuid','NULL','Owner','FK identity.users'),('status','text','NOT NULL','open, investigating, remediation, verified, closed','CHECK'),('resolution_payload','jsonb','NULL','Evidence of correction',''),('verified_by','uuid','NULL','Independent verifier','FK identity.users'),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()'),('closed_at','timestamptz','NULL','Closed','')])
table('accounting','chart_accounts','Versioned chart of accounts',[
('id','uuid','NOT NULL','Account ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('legal_entity_id','uuid','NOT NULL','Entity','FK tenancy.legal_entities'),('account_code','text','NOT NULL','Account code','UNIQUE per entity'),('account_name','text','NOT NULL','Account name',''),('parent_account_id','uuid','NULL','Parent account','Self FK'),('account_type','text','NOT NULL','asset, liability, equity, income, expense','CHECK'),('normal_balance','text','NOT NULL','debit, credit','CHECK'),('allow_posting','boolean','NOT NULL','Posting allowed','DEFAULT true'),('effective_from','date','NOT NULL','Effective start',''),('effective_to','date','NULL','Effective end','')])
table('accounting','journal_entries','Journal headers',[
('id','uuid','NOT NULL','Journal ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('legal_entity_id','uuid','NOT NULL','Entity','FK tenancy.legal_entities'),('period_id','uuid','NOT NULL','Accounting period','FK config.accounting_periods'),('transaction_id','uuid','NULL','Origin transaction','FK operations.transactions'),('entry_number','text','NOT NULL','Journal number','UNIQUE per entity'),('entry_date','date','NOT NULL','Accounting date',''),('description','text','NOT NULL','Narration',''),('currency_code','char(3)','NOT NULL','Functional/transaction currency policy',''),('status','text','NOT NULL','draft, approved, posted, reversed','CHECK'),('rule_snapshot','jsonb','NOT NULL','Applied policy/rule versions',''),('posted_at','timestamptz','NULL','Posting timestamp',''),('posted_by','uuid','NULL','Posting service/user','FK identity.users'),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()')])
table('accounting','journal_lines','Journal detail lines',[
('id','uuid','NOT NULL','Journal line ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('journal_entry_id','uuid','NOT NULL','Journal header','FK accounting.journal_entries'),('line_no','integer','NOT NULL','Line sequence','UNIQUE per journal'),('account_id','uuid','NOT NULL','Chart account','FK accounting.chart_accounts'),('description','text','NULL','Line memo',''),('debit','numeric(20,6)','NOT NULL','Debit amount','CHECK >= 0'),('credit','numeric(20,6)','NOT NULL','Credit amount','CHECK >= 0'),('currency_code','char(3)','NOT NULL','Currency',''),('cost_center_id','uuid','NULL','Cost center dimension','FK config dimensions when implemented'),('counterparty_id','uuid','NULL','Related counterparty','FK master.counterparties'),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()'),('CHECK ((debit = 0 AND credit > 0) OR (credit = 0 AND debit > 0))','constraint','','Exactly one side positive','CHECK')])
table('treasury','bank_accounts','Bank account registry',[
('id','uuid','NOT NULL','Bank account ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('legal_entity_id','uuid','NOT NULL','Owner entity','FK tenancy.legal_entities'),('bank_name','text','NOT NULL','Bank name',''),('account_reference_masked','text','NOT NULL','Masked account reference',''),('currency_code','char(3)','NOT NULL','Account currency',''),('verification_status','text','NOT NULL','unverified, verified, blocked','CHECK'),('effective_from','date','NOT NULL','Effective start',''),('effective_to','date','NULL','Effective end','')])
table('treasury','bank_transactions','Imported bank movements',[
('id','uuid','NOT NULL','Bank movement ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('bank_account_id','uuid','NOT NULL','Bank account','FK treasury.bank_accounts'),('external_reference','text','NULL','Bank reference',''),('booking_date','date','NOT NULL','Bank booking date',''),('value_date','date','NULL','Value date',''),('amount','numeric(20,6)','NOT NULL','Signed bank amount',''),('currency_code','char(3)','NOT NULL','Currency',''),('description','text','NOT NULL','Bank description',''),('source_batch_id','uuid','NOT NULL','Import batch',''),('dedupe_key','text','NOT NULL','Stable source identity','UNIQUE per account'),('match_status','text','NOT NULL','unmatched, proposed, matched, exception','CHECK')])
table('treasury','reconciliation_matches','Links bank movement to business record',[
('id','uuid','NOT NULL','Match ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('bank_transaction_id','uuid','NOT NULL','Bank movement','FK treasury.bank_transactions'),('transaction_id','uuid','NULL','Related transaction','FK operations.transactions'),('journal_line_id','uuid','NULL','Related journal line','FK accounting.journal_lines'),('matched_amount','numeric(20,6)','NOT NULL','Applied amount','CHECK > 0'),('match_method','text','NOT NULL','reference, exact, rule, human',''),('confidence','numeric(5,4)','NULL','Model score; not proof','CHECK 0..1'),('status','text','NOT NULL','proposed, approved, reversed','CHECK'),('approved_by','uuid','NULL','Approver','FK identity.users')])
table('integrations','inbox_events','Inbound integration deduplication',[
('id','uuid','NOT NULL','Inbox row ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('provider','text','NOT NULL','Provider/system',''),('external_event_id','text','NOT NULL','Provider event identity',''),('payload_hash','char(64)','NOT NULL','Payload hash',''),('status','text','NOT NULL','received, processing, processed, failed','CHECK'),('received_at','timestamptz','NOT NULL','Received','DEFAULT now()'),('processed_at','timestamptz','NULL','Processed',''),('UNIQUE(organization_id,provider,external_event_id)','constraint','','Deduplicate webhook/event','UNIQUE')])
table('integrations','outbox_events','Transactional outbox for reliable event publication',[
('id','uuid','NOT NULL','Outbox ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('aggregate_type','text','NOT NULL','Aggregate kind',''),('aggregate_id','uuid','NOT NULL','Aggregate identifier',''),('event_type','text','NOT NULL','Event name',''),('payload','jsonb','NOT NULL','Versioned event envelope',''),('occurred_at','timestamptz','NOT NULL','Event time','DEFAULT now()'),('published_at','timestamptz','NULL','Publication timestamp',''),('attempt_count','integer','NOT NULL','Publish attempts','DEFAULT 0')])
table('audit','audit_events','Append-only audit log',[
('id','uuid','NOT NULL','Audit event ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('actor_type','text','NOT NULL','user, service, integration',''),('actor_id','text','NULL','Actor identity',''),('action','text','NOT NULL','Action performed',''),('resource_type','text','NOT NULL','Resource type',''),('resource_id','uuid','NULL','Resource ID',''),('before_hash','char(64)','NULL','Previous state hash',''),('after_hash','char(64)','NULL','New state hash',''),('trace_id','uuid','NOT NULL','End-to-end trace',''),('occurred_at','timestamptz','NOT NULL','Event time','DEFAULT now()'),('metadata','jsonb','NOT NULL','Non-sensitive audit metadata','DEFAULT {}')])
table('tax','tax_calculation_runs','Reproducible tax calculations',[
('id','uuid','NOT NULL','Tax calculation run ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('legal_entity_id','uuid','NOT NULL','Entity','FK tenancy.legal_entities'),('period_id','uuid','NOT NULL','Period','FK config.accounting_periods'),('tax_type','text','NOT NULL','ISR, IVA, withholding, etc.',''),('rule_version_id','uuid','NOT NULL','Rule used','FK controls.rule_versions'),('input_snapshot','jsonb','NOT NULL','Immutable calculation inputs',''),('result_snapshot','jsonb','NOT NULL','Reproducible result',''),('status','text','NOT NULL','draft, reviewed, approved, filed','CHECK'),('reviewed_by','uuid','NULL','Reviewer','FK identity.users'),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()')])
table('payroll','payroll_runs','Payroll execution batch',[
('id','uuid','NOT NULL','Payroll run ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('legal_entity_id','uuid','NOT NULL','Entity','FK tenancy.legal_entities'),('period_start','date','NOT NULL','Start date',''),('period_end','date','NOT NULL','End date','CHECK'),('rule_set_version','text','NOT NULL','Payroll rule version',''),('status','text','NOT NULL','draft, calculated, reviewed, approved, paid, closed','CHECK'),('gross_total','numeric(20,6)','NOT NULL','Gross total','DEFAULT 0'),('deduction_total','numeric(20,6)','NOT NULL','Deductions','DEFAULT 0'),('net_total','numeric(20,6)','NOT NULL','Net total','DEFAULT 0'),('created_at','timestamptz','NOT NULL','Created','DEFAULT now()')])
table('payroll','payroll_items','Per-employee payroll components',[
('id','uuid','NOT NULL','Payroll item ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('payroll_run_id','uuid','NOT NULL','Payroll run','FK payroll.payroll_runs'),('employee_counterparty_id','uuid','NOT NULL','Employee','FK master.counterparties'),('concept_code','text','NOT NULL','Earning/deduction concept',''),('quantity','numeric(20,6)','NULL','Units/days/hours',''),('rate','numeric(20,6)','NULL','Rate',''),('amount','numeric(20,6)','NOT NULL','Amount',''),('tax_treatment','text','NOT NULL','Taxability classification','')])
table('inventory','stock_movements','Inventory movements',[
('id','uuid','NOT NULL','Movement ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('legal_entity_id','uuid','NOT NULL','Entity','FK tenancy.legal_entities'),('item_id','uuid','NOT NULL','Item','FK master/items future'),('warehouse_id','uuid','NOT NULL','Warehouse',''),('movement_type','text','NOT NULL','receipt, issue, transfer, adjustment, return',''),('quantity','numeric(20,6)','NOT NULL','Quantity with sign policy',''),('unit_code','text','NOT NULL','Unit',''),('unit_cost','numeric(20,6)','NULL','Unit cost',''),('source_transaction_id','uuid','NULL','Origin transaction','FK operations.transactions'),('occurred_at','timestamptz','NOT NULL','Movement time','')])
table('assets','fixed_assets','Fixed asset register',[
('id','uuid','NOT NULL','Asset ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('legal_entity_id','uuid','NOT NULL','Entity','FK tenancy.legal_entities'),('asset_tag','text','NOT NULL','Unique asset tag','UNIQUE per entity'),('description','text','NOT NULL','Asset description',''),('acquisition_transaction_id','uuid','NULL','Acquisition transaction','FK operations.transactions'),('capitalized_cost','numeric(20,6)','NOT NULL','Accounting cost','CHECK >= 0'),('acquired_on','date','NOT NULL','Acquisition date',''),('placed_in_service_on','date','NULL','In-service date',''),('useful_life_months','integer','NULL','Accounting useful life','CHECK > 0'),('depreciation_method','text','NOT NULL','Configured accounting method',''),('status','text','NOT NULL','active, impaired, disposed','CHECK')])
table('budget','budget_lines','Budget allocation lines',[
('id','uuid','NOT NULL','Budget line ID','PK'),('organization_id','uuid','NOT NULL','Tenant','FK; RLS'),('legal_entity_id','uuid','NOT NULL','Entity','FK tenancy.legal_entities'),('budget_id','uuid','NOT NULL','Budget header','FK future budget header'),('line_code','text','NOT NULL','Budget line code',''),('period_id','uuid','NOT NULL','Period','FK config.accounting_periods'),('cost_center_id','uuid','NULL','Cost center',''),('approved_amount','numeric(20,6)','NOT NULL','Approved allocation','CHECK >= 0'),('committed_amount','numeric(20,6)','NOT NULL','Committed amount','DEFAULT 0'),('recognized_amount','numeric(20,6)','NOT NULL','Recognized/used amount','DEFAULT 0'),('paid_amount','numeric(20,6)','NOT NULL','Paid amount','DEFAULT 0')])

with (O/'schemas'/'data_dictionary.csv').open('w',newline='',encoding='utf-8-sig') as f:
    w=csv.writer(f); w.writerow(['schema','table','purpose','column_or_constraint','sql_type','nullability','description','relation_or_constraint']); w.writerows(D)

# OpenAPI starter contract, versioned and explicit tenant scope through auth claims.
openapi='''openapi: 3.1.0
info:
  title: NODALTRA Accounting OS API
  version: 0.1.0-draft
  description: >-
    Initial executable API contract for intake, evidence, economic operations,
    checkpoints, approvals, journals and period close. Tenant scope is derived
    from authenticated claims; client-supplied tenant IDs are never trusted alone.
servers:
  - url: https://api.example.invalid/v1
security:
  - bearerAuth: []
paths:
  /participants:
    post:
      operationId: createParticipant
      summary: Create or invite a participant within the authenticated organization
      parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }]
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/ParticipantCreate' }
      responses:
        '201': { description: Participant created }
        '409': { description: Duplicate or conflicting identity }
        '422': { description: Validation failure }
  /intake/forms/{formKey}:
    get:
      operationId: getIntakeForm
      parameters:
        - in: path
          name: formKey
          required: true
          schema: { type: string }
      responses:
        '200':
          description: Published form schema and prefilled permitted values
          content:
            application/json:
              schema: { $ref: '#/components/schemas/IntakeForm' }
  /intake/submissions:
    post:
      operationId: submitIntake
      parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }]
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/IntakeSubmission' }
      responses:
        '202': { description: Accepted for validation; not yet an accounting posting }
        '409': { description: Duplicate submission }
        '422': { description: Invalid payload }
  /documents/upload-intents:
    post:
      operationId: createDocumentUploadIntent
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/UploadIntentRequest' }
      responses:
        '201':
          description: Short-lived signed upload URL and document ID
          content:
            application/json:
              schema: { $ref: '#/components/schemas/UploadIntent' }
  /data-requests:
    post:
      operationId: createDataRequest
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/DataRequestCreate' }
      responses:
        '201': { description: Data request created and assigned }
    get:
      operationId: listDataRequests
      parameters:
        - in: query
          name: status
          schema: { type: string }
        - in: query
          name: participantId
          schema: { type: string, format: uuid }
      responses:
        '200': { description: Paginated data requests }
  /transactions:
    post:
      operationId: createEconomicTransaction
      parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }]
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/TransactionCreate' }
      responses:
        '201': { description: Transaction created in draft/validating state }
        '409': { description: Idempotency conflict }
  /transactions/{transactionId}/validate:
    post:
      operationId: validateTransaction
      parameters:
        - in: path
          name: transactionId
          required: true
          schema: { type: string, format: uuid }
      responses:
        '200':
          description: Checkpoint results; BLOCK/REVIEW do not post
          content:
            application/json:
              schema: { $ref: '#/components/schemas/ValidationResult' }
  /transactions/{transactionId}/workflow:
    post:
      operationId: startTransactionWorkflow
      parameters:
        - in: path
          name: transactionId
          required: true
          schema: { type: string, format: uuid }
      responses:
        '202': { description: Workflow started or resumed }
  /approvals/{approvalId}/decision:
    post:
      operationId: decideApproval
      parameters:
        - in: path
          name: approvalId
          required: true
          schema: { type: string, format: uuid }
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/ApprovalDecision' }
      responses:
        '200': { description: Decision recorded with SOD checks }
        '403': { description: Approver lacks authority or violates segregation }
  /journals:
    post:
      operationId: createJournalDraft
      parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }]
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/JournalDraft' }
      responses:
        '201': { description: Draft created; not posted }
        '422': { description: Invalid or unbalanced lines }
  /journals/{journalId}/post:
    post:
      operationId: postJournal
      parameters:
        - in: path
          name: journalId
          required: true
          schema: { type: string, format: uuid }
        - $ref: '#/components/parameters/IdempotencyKey'
      responses:
        '200': { description: Posted atomically }
        '409': { description: Period closed, journal already posted or state conflict }
        '422': { description: Failed accounting invariants }
  /exceptions/{exceptionId}/resolve:
    post:
      operationId: resolveException
      parameters:
        - in: path
          name: exceptionId
          required: true
          schema: { type: string, format: uuid }
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/ExceptionResolution' }
      responses:
        '202': { description: Resolution submitted; independent verification required }
  /periods/{periodId}/close-check:
    post:
      operationId: runPeriodCloseCheck
      parameters:
        - in: path
          name: periodId
          required: true
          schema: { type: string, format: uuid }
      responses:
        '200': { description: Close checklist and blockers }
        '409': { description: Period cannot be closed }
components:
  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT
  parameters:
    IdempotencyKey:
      in: header
      name: Idempotency-Key
      required: true
      schema: { type: string, minLength: 16, maxLength: 128 }
  schemas:
    ParticipantCreate:
      type: object
      required: [participantType, displayName]
      properties:
        participantType: { type: string, enum: [taxpayer, employee, supplier, department, customer, other] }
        displayName: { type: string, minLength: 1 }
        email: { type: string, format: email }
        phoneE164: { type: string }
    IntakeForm:
      type: object
      required: [formKey, version, fields]
      properties:
        formKey: { type: string }
        version: { type: integer }
        fields: { type: array, items: { type: object, required: [key, type] } }
        prefilled: { type: object }
    UploadIntentRequest:
      type: object
      required: [fileName, declaredMimeType, sizeBytes, sha256, purpose]
      properties:
        fileName: { type: string }
        declaredMimeType: { type: string }
        sizeBytes: { type: integer, minimum: 1 }
        sha256: { type: string, pattern: '^[a-fA-F0-9]{64}$' }
        purpose: { type: string }
    UploadIntent:
      type: object
      required: [documentId, uploadUrl, expiresAt]
      properties:
        documentId: { type: string, format: uuid }
        uploadUrl: { type: string, format: uri }
        expiresAt: { type: string, format: date-time }
    IntakeSubmission:
      type: object
      required: [formKey, formVersion, answers]
      properties:
        formKey: { type: string }
        formVersion: { type: integer }
        participantId: { type: string, format: uuid }
        requestId: { type: string, format: uuid }
        answers: { type: object }
        documentIds: { type: array, items: { type: string, format: uuid } }
    DataRequestCreate:
      type: object
      required: [participantId, requirementCode, requestedPayload]
      properties:
        participantId: { type: string, format: uuid }
        transactionId: { type: string, format: uuid }
        requirementCode: { type: string }
        requestedPayload: { type: object }
        dueAt: { type: string, format: date-time }
    TransactionCreate:
      type: object
      required: [legalEntityId, economicEventId, transactionType, transactionDate, currencyCode, grossAmount]
      properties:
        legalEntityId: { type: string, format: uuid }
        economicEventId: { type: string, format: uuid }
        transactionType: { type: string }
        transactionDate: { type: string, format: date }
        currencyCode: { type: string, minLength: 3, maxLength: 3 }
        grossAmount: { type: string, pattern: '^[0-9]+(\\.[0-9]{1,6})?$' }
    ValidationResult:
      type: object
      required: [transactionId, overallStatus, checkpoints]
      properties:
        transactionId: { type: string, format: uuid }
        overallStatus: { type: string, enum: [pass, warn, review, block] }
        checkpoints: { type: array, items: { type: object, required: [checkpointKey, status] } }
    ApprovalDecision:
      type: object
      required: [decision]
      properties:
        decision: { type: string, enum: [approved, rejected, returned] }
        reason: { type: string }
    JournalDraft:
      type: object
      required: [legalEntityId, periodId, entryDate, currencyCode, description, lines]
      properties:
        legalEntityId: { type: string, format: uuid }
        periodId: { type: string, format: uuid }
        entryDate: { type: string, format: date }
        currencyCode: { type: string }
        description: { type: string }
        transactionId: { type: string, format: uuid }
        lines:
          type: array
          minItems: 2
          items:
            type: object
            required: [accountId, debit, credit]
            properties:
              accountId: { type: string, format: uuid }
              debit: { type: string }
              credit: { type: string }
    ExceptionResolution:
      type: object
      required: [resolutionCode, evidenceDocumentIds]
      properties:
        resolutionCode: { type: string }
        explanation: { type: string }
        evidenceDocumentIds: { type: array, items: { type: string, format: uuid } }
'''
(O/'contracts'/'openapi.yaml').write_text(openapi,encoding='utf-8')

# Event envelope contract
(O/'contracts'/'event-envelope.schema.json').write_text(json.dumps({
 "$schema":"https://json-schema.org/draft/2020-12/schema","title":"NODALTRA Event Envelope","type":"object","required":["event_id","event_type","event_version","occurred_at","organization_id","trace_id","idempotency_key","payload"],"properties":{
 "event_id":{"type":"string","format":"uuid"},"event_type":{"type":"string"},"event_version":{"type":"integer","minimum":1},"occurred_at":{"type":"string","format":"date-time"},"organization_id":{"type":"string","format":"uuid"},"legal_entity_id":{"type":["string","null"],"format":"uuid"},"trace_id":{"type":"string","format":"uuid"},"idempotency_key":{"type":"string","minLength":16},"actor":{"type":"object","properties":{"type":{"type":"string"},"id":{"type":["string","null"]}}},"payload":{"type":"object"}},"additionalProperties":False},indent=2),encoding='utf-8')

rules='''# Rule-set template (no production tax rule is pre-approved)
rule_set:
  rule_key: "MX.EXAMPLE.DOMAIN.RULE"
  version: 1
  jurisdiction: "MX-FEDERAL"
  domain: "accounting|tax|payroll|workflow|budget"
  source:
    authority: "official_source_or_approved_policy"
    reference: "URL_or_article_reference"
    source_hash: "sha256-of-source-snapshot"
  validity:
    effective_from: "YYYY-MM-DD"
    effective_to: null
    applies_to:
      entity_types: []
      regimes: []
      transaction_types: []
  inputs:
    - key: "input_key"
      type: "decimal|string|date|boolean|reference"
      required: true
      source_allowlist: ["verified_document", "official_connector", "approved_user_input"]
  preconditions:
    - id: "PRE-001"
      expression: "typed_expression_only"
  calculation:
    engine: "deterministic-dsl"
    expression: "placeholder_not_executable_until_reviewed"
    rounding_policy: "configured_currency_precision"
  validations:
    - id: "VAL-001"
      severity: "BLOCK|REVIEW|WARN"
      expression: "typed_expression_only"
      failure_code: "RULE_VALIDATION_FAILED"
  outputs:
    - key: "result_key"
      type: "decimal|string|boolean|object"
  tests:
    fixtures: []
    expected_results: []
  governance:
    status: "draft"
    prepared_by: "user_or_service_id"
    reviewed_by: null
    approved_by: null
    approval_required_roles: ["accounting_policy_owner", "tax_specialist"]
    deployment_requires_regression_pass: true
'''
(O/'contracts'/'ruleset-template.yaml').write_text(rules,encoding='utf-8')

print('data dictionary rows',len(D),'openapi',len(openapi),'schemas created')
