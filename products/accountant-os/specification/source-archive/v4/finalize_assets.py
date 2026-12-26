from pathlib import Path
import csv, json, yaml, re, collections
ROOT=Path('/mnt/data/NODALTRA_Accounting_OS_Blueprint_v2')
def readcsv(p):
    with open(p,encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
def writecsv(p,rows,fields=None):
    fields=fields or list(rows[0].keys())
    with open(p,'w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(rows)

# add further field-level tables for full operational coverage
p=ROOT/'schemas/data_dictionary.csv'; dd=readcsv(p)
def add_table(s,t,purpose,cols):
    have={(r['schema'],r['table'],r['column_or_constraint']) for r in dd}
    for name,typ,nul,desc,rel in cols:
        if (s,t,name) not in have:
            dd.append(dict(schema=s,table=t,purpose=purpose,column_or_constraint=name,sql_type=typ,nullability=nul,description=desc,relation_or_constraint=rel))
def common(org=True,entity=False):
    x=[('id','uuid','NOT NULL','Primary identifier','PK')]
    if org:x.append(('organization_id','uuid','NOT NULL','Owning organization','FK tenancy.organizations; RLS'))
    if entity:x.append(('legal_entity_id','uuid','NOT NULL','Legal entity context','FK tenancy.legal_entities'))
    x += [('created_at','timestamptz','NOT NULL','Creation time','DEFAULT now()'),('updated_at','timestamptz','NOT NULL','Update time','DEFAULT now()')]
    return x
add_table('tax','tax_period_obligations','Obligation calendar by entity and period',common(entity=True)+[
('period_id','uuid','NOT NULL','Accounting period','FK config.accounting_periods'),('obligation_key','text','NOT NULL','Obligation identifier',''),('due_date','date','NOT NULL','Statutory due date',''),('status','text','NOT NULL','Upcoming, preparing, awaiting_approval, filed, paid, overdue, not_applicable',''),('source_rule_version_id','uuid','NOT NULL','Effective obligation rule','FK governance.rule_versions'),('responsible_user_id','uuid','NULL','Responsible reviewer','FK identity.users'),('filed_at','timestamptz','NULL','Filing confirmation timestamp',''),('acknowledgment_document_id','uuid','NULL','Official acknowledgment','FK documents.documents')])
add_table('tax','tax_workpapers','Reproducible tax calculation workpapers',common(entity=True)+[
('calculation_run_id','uuid','NOT NULL','Calculation run','FK tax.tax_calculation_runs'),('workpaper_key','text','NOT NULL','Workpaper category',''),('input_snapshot','jsonb','NOT NULL','Input rows and source references',''),('formula_version','text','NOT NULL','Formula implementation version',''),('result_amount','numeric(20,6)','NOT NULL','Calculated result',''),('reconciliation_result','jsonb','NOT NULL','Tie-out to ledger/CFDI/payments',''),('review_status','text','NOT NULL','Draft, review, approved, rejected',''),('reviewed_by','uuid','NULL','Reviewer','FK identity.users')])
add_table('tax','tax_return_submissions','Prepared/submitted returns and official acknowledgments',common(entity=True)+[
('obligation_id','uuid','NOT NULL','Related obligation','FK tax.tax_period_obligations'),('calculation_run_id','uuid','NOT NULL','Calculation run','FK tax.tax_calculation_runs'),('submission_channel','text','NOT NULL','Official API, portal-assisted, manual official channel',''),('submission_reference','text','NULL','External confirmation reference',''),('submitted_at','timestamptz','NULL','Submission time',''),('acknowledgment_document_id','uuid','NULL','Acknowledgment evidence','FK documents.documents'),('payment_reference','text','NULL','Payment line/reference',''),('status','text','NOT NULL','Prepared, awaiting_approval, submitted, acknowledged, rejected, paid',''),('authorized_by','uuid','NULL','Authorized human','FK identity.users')])
add_table('payroll','social_security_runs','Social security and housing contribution runs',common(entity=True)+[
('payroll_run_id','uuid','NOT NULL','Related payroll run','FK payroll.payroll_runs'),('period_start','date','NOT NULL','Period start',''),('period_end','date','NOT NULL','Period end',''),('system_code','text','NOT NULL','SUA, IMSS, INFONAVIT, SIPARE or other',''),('source_version','text','NOT NULL','Official tool/version or rule version',''),('calculation_snapshot','jsonb','NOT NULL','Worker-level inputs and outputs',''),('total_amount','numeric(20,6)','NOT NULL','Total contribution','CHECK >= 0'),('payment_line_reference','text','NULL','Official payment reference',''),('status','text','NOT NULL','Prepared, reviewed, approved, paid, reconciled','')])
add_table('receivables','receivable_applications','Apply receipts/credit notes to AR open items',common(entity=True)+[
('receivable_item_id','uuid','NOT NULL','Open receivable','FK receivables.receivable_items'),('transaction_id','uuid','NOT NULL','Receipt/credit transaction','FK operations.transactions'),('applied_amount','numeric(20,6)','NOT NULL','Amount applied','CHECK > 0'),('applied_at','timestamptz','NOT NULL','Application date',''),('applied_by','uuid','NULL','User or system actor','FK identity.users'),('status','text','NOT NULL','Proposed, approved, applied, reversed','')])
add_table('payables','payable_applications','Apply payments/credit notes to AP open items',common(entity=True)+[
('payable_item_id','uuid','NOT NULL','Open payable','FK payables.payable_items'),('transaction_id','uuid','NOT NULL','Payment/credit transaction','FK operations.transactions'),('applied_amount','numeric(20,6)','NOT NULL','Amount applied','CHECK > 0'),('applied_at','timestamptz','NOT NULL','Application date',''),('applied_by','uuid','NULL','User or system actor','FK identity.users'),('status','text','NOT NULL','Proposed, approved, applied, reversed','')])
add_table('inventory','inventory_cost_layers','Cost layers for configured inventory valuation',common(entity=True)+[
('item_id','uuid','NOT NULL','Inventory item','FK inventory.items'),('warehouse_id','uuid','NOT NULL','Warehouse','FK inventory.warehouses'),('source_transaction_id','uuid','NOT NULL','Originating receipt/production','FK operations.transactions'),('received_quantity','numeric(20,6)','NOT NULL','Quantity initially received','CHECK >= 0'),('remaining_quantity','numeric(20,6)','NOT NULL','Quantity remaining','CHECK >= 0'),('unit_cost','numeric(20,6)','NOT NULL','Unit cost','CHECK >= 0'),('currency_code','char(3)','NOT NULL','Currency',''),('effective_at','timestamptz','NOT NULL','Cost layer time','')])
add_table('assets','depreciation_runs','Effective-dated depreciation calculation batches',common(entity=True)+[
('period_id','uuid','NOT NULL','Accounting period','FK config.accounting_periods'),('book_or_tax','text','NOT NULL','Book or tax schedule',''),('rule_version_id','uuid','NOT NULL','Applicable rule/policy','FK governance.rule_versions'),('run_number','integer','NOT NULL','Run number','CHECK > 0'),('input_snapshot','jsonb','NOT NULL','Asset schedule snapshot',''),('total_depreciation','numeric(20,6)','NOT NULL','Total calculated depreciation','CHECK >= 0'),('journal_entry_id','uuid','NULL','Posted journal','FK accounting.journal_entries'),('status','text','NOT NULL','Draft, validated, approved, posted, reversed','')])
add_table('budget','budget_commitments','Budget commitments linked to procurement and contracts',common(entity=True)+[
('budget_line_id','uuid','NOT NULL','Budget line','FK budget.budget_lines'),('transaction_id','uuid','NOT NULL','Procurement or contract transaction','FK operations.transactions'),('commitment_reference','text','NOT NULL','Commitment identifier',''),('committed_amount','numeric(20,6)','NOT NULL','Committed amount','CHECK >= 0'),('released_amount','numeric(20,6)','NOT NULL','Released amount','DEFAULT 0'),('status','text','NOT NULL','Active, partially_released, released, closed',''),('approved_by','uuid','NULL','Approver','FK identity.users')])
add_table('audit','audit_findings','Audit findings and remediation lifecycle',common(entity=True)+[
('finding_key','text','NOT NULL','Finding identifier',''),('source_control_id','uuid','NULL','Control definition','FK controls.control_definitions'),('transaction_id','uuid','NULL','Affected transaction','FK operations.transactions'),('risk_level','text','NOT NULL','Critical, high, medium, low',''),('root_cause','text','NOT NULL','Root cause description',''),('finding_description','text','NOT NULL','Observed condition',''),('evidence_refs','jsonb','NOT NULL','Source evidence references',''),('owner_user_id','uuid','NULL','Responsible owner','FK identity.users'),('due_at','timestamptz','NULL','Due date',''),('status','text','NOT NULL','Open, investigated, remediation, verification, closed',''),('closed_by','uuid','NULL','Independent closer','FK identity.users')])
add_table('integrations','sync_cursors','Provider sync cursor and checkpoint',common()+[
('connection_id','uuid','NOT NULL','External connection','FK integrations.external_connections'),('resource_key','text','NOT NULL','Resource type',''),('cursor_value','text','NULL','Provider cursor/page token',''),('last_event_at','timestamptz','NULL','Last event time',''),('last_success_at','timestamptz','NULL','Last successful sync',''),('status','text','NOT NULL','Active, paused, failed','')])
add_table('reporting','report_schedules','Scheduled report generation and distribution',common(entity=True)+[
('report_type','text','NOT NULL','Report type',''),('schedule_expression','text','NOT NULL','Schedule expression',''),('recipient_scope','jsonb','NOT NULL','Authorized recipients',''),('parameters','jsonb','NOT NULL','Report parameters',''),('enabled','boolean','NOT NULL','Schedule active','DEFAULT true'),('last_run_at','timestamptz','NULL','Last execution',''),('next_run_at','timestamptz','NULL','Next execution','')])
add_table('governance','module_contract_tests','Acceptance suites assigned to module contract versions',common()+[
('module_contract_id','uuid','NOT NULL','Module contract','FK governance.module_contracts'),('test_id','text','NOT NULL','Stable acceptance test',''),('test_type','text','NOT NULL','Unit, integration, E2E, security, accounting invariant',''),('preconditions','jsonb','NOT NULL','Test setup',''),('action','jsonb','NOT NULL','Command or scenario',''),('expected_result','jsonb','NOT NULL','Expected result',''),('last_result','text','NULL','Pass, fail, blocked, not_run',''),('last_run_at','timestamptz','NULL','Last run','')])
writecsv(p,dd)

# Enrich task catalog mapping each row to exact module, automation mode, gate and interface.
tp=ROOT/'task_catalog.csv'; tasks=readcsv(tp)
module_map={'Configuración':'M01','Participantes':'M03','Captura':'M04','Ventas':'M09','Compras':'M10','Gastos':'M11','Tesorería':'M13','Contabilidad':'M14','Fiscal':'M15','Nómina':'M16','Inventario y costos':'M17','Activos':'M18','Presupuesto':'M19','Reporting':'M20','Auditoría':'M21','Cierre':'M22','Despachos':'M23','Gobierno':'M24','Decision Workbench':'M25','Normativa':'M26','Control':'M21'}
for r in tasks:
    r['module_id']=module_map.get(r['domain'],'M07')
    txt=(r['task']+' '+r['automation']).lower()
    if any(k in txt for k in ['aprobar','autorizar','decisión','decidir','dictamen','interpret','criterio','excepción material','presentar declaración','liberar pago','cierre anual','activar regla']):
        r['automation_mode']='HUMAN_DECISION_GATE'
        r['human_decision_gate']='Yes: authorized professional or designated approver; reason and evidence mandatory'
        r['primary_interface']='Decision Workbench'
    elif any(k in txt for k in ['revisar','validar','conciliar','clasificar','detectar','calcular','generar','extraer','verificar','analizar','recordatorio','solicitar']):
        r['automation_mode']='AUTOMATED_WITH_EXCEPTION_REVIEW'
        r['human_decision_gate']='Only when checkpoint returns REVIEW/BLOCK or policy requires approval'
        r['primary_interface']='Operations Control Center'
    else:
        r['automation_mode']='AUTOMATED_OR_GUIDED_CAPTURE'
        r['human_decision_gate']='No routine gate; escalate material exception or statutory reserved act'
        r['primary_interface']='Input Portal / Module Workspace'
    r['trigger_frequency']='Event-driven' if r['domain'] not in ('Cierre','Fiscal') else 'Event-driven + statutory/periodic schedule'
    r['lineage_requirement']='Persist source refs, rule/config version, actor, timestamps and trace_id'
writecsv(tp,tasks)

# Enrich control rows with explicit module and control type.
cp=ROOT/'control_matrix.csv'; controls=readcsv(cp)
for r in controls:
    cid=r['control_id']
    prefix=cid.split('-')[0]
    mod={'CTX':'M01','ID':'M03','PRIV':'M03','MDM':'M02','DOC':'M05','INPUT':'M04','DATA':'M07','TAX':'M15','VEND':'M10','PROC':'M10','EXP':'M11','AR':'M12','AP':'M12','BANK':'M13','GL':'M14','PAY':'M16','INV':'M17','ASSET':'M18','BUD':'M19','REP':'M20','AUD':'M21','CLOSE':'M22','FIRM':'M23','GOV':'M24','DEC':'M25','REG':'M26','RULE':'M26','CFG':'M01','SOD':'M08','WF':'M08','CTRL':'M21','INT':'M07','SEC':'M03','PERIOD':'M01'}.get(prefix,'M07')
    r['module_id']=mod
    pc=r['preventive_control'].lower()
    r['control_type']='PREVENTIVE' if any(k in pc for k in ['impedir','bloquear','validar','requerir','exigir','política','único','mfa','aislamiento','versionar']) else 'DETECTIVE_CORRECTIVE'
    r['evidence_required']='Persist result, source references, actor/service, rule version and timestamp'
writecsv(cp,controls)

# Module contracts in YAML: one contract per module, generated from catalog.
mods=readcsv(ROOT/'module_catalog.csv')
contract_list=[]
for m in mods:
    contract_list.append({'module_key':m['module_id'],'name':m['module'],'version':'1.0.0-draft','domain':m['domain'],'purpose':m['scope'],'inputs':[x.strip() for x in m['inputs'].split(',')],'outputs':[x.strip() for x in m['outputs'].split(',')],'dependencies':[x.strip() for x in m['dependencies'].split(',')],'invariants':[m['invariant']],'accountable_owner':m['accountable_owner'],'required_checkpoints':['CP-00','CP-01','CP-04','CP-05','CP-07','CP-09','CP-10','CP-12'],'human_decision_gates':['Materiality thresholds','Legal/tax uncertainty','Policy override','Statutory reserved act'],'acceptance_suite':f'tests/acceptance_scenarios.csv#{m["module_id"]}','status':'SPECIFIED_NOT_IMPLEMENTED'})
(ROOT/'contracts'/'module-contracts.yaml').write_text(yaml.safe_dump({'contracts':contract_list},allow_unicode=True,sort_keys=False),encoding='utf-8')

print('final assets', 'tasks',len(tasks),'controls',len(controls),'data_dictionary',len(dd),'tables',len(set((r['schema'],r['table']) for r in dd)),'modules',len(mods))
