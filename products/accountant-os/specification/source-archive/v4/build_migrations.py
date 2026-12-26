from pathlib import Path
import csv,re,collections
ROOT=Path('/mnt/data/NODALTRA_Accounting_OS_Blueprint_v2')
rows=list(csv.DictReader(open(ROOT/'schemas/data_dictionary.csv',encoding='utf-8-sig')))
tables=collections.OrderedDict()
for r in rows:
    if r['sql_type']=='constraint':
        tables.setdefault((r['schema'],r['table']),[]).append(('__constraint__',r))
    else:
        tables.setdefault((r['schema'],r['table']),[]).append(('__column__',r))

def q(x): return '"'+x.replace('"','""')+'"'
def safe_name(x): return re.sub('[^a-zA-Z0-9_]+','_',x)[:55]
def default_sql(rel,typ):
    if rel.startswith('DEFAULT '):
        v=rel[len('DEFAULT '):]
        if v=='{}': return "'{}'::jsonb"
        if v=='[]': return "'[]'::jsonb"
        if v in ('MX','MXN','America/Mexico_City'): return "'"+v.replace("'","''")+"'"
        if v.lower() in ('true','false','null') or re.fullmatch(r'-?\d+(\.\d+)?',v) or v.lower().endswith(')'): return v
        return "'"+v.replace("'","''")+"'"
    return None

def fk_target(rel, schema, table, col):
    s=rel.lower()
    if s=='self fk': return schema,table
    if col=='organization_id' and ('rls' in s or s=='fk tenancy.organizations'): return 'tenancy','organizations'
    m=re.search(r'fk\s+([a-z0-9_]+)\.([a-z0-9_]+)',s)
    if m: return m.group(1),m.group(2)
    if 'config dimensions' in s: return 'config','dimensions'
    if 'master/items' in s: return 'inventory','items'
    if 'future budget header' in s: return 'budget','budgets'
    # relation abbreviated as FK; infer explicit known column/table pairs
    mapping={
      ('identity','memberships','organization_id'):('tenancy','organizations'),
      ('identity','memberships','user_id'):('identity','users'),
      ('identity','participants','user_id'):('identity','users'),
      ('accounting','journal_lines','journal_entry_id'):('accounting','journal_entries'),
      ('accounting','journal_lines','account_id'):('accounting','chart_accounts'),
      ('workflow','approvals','workflow_case_id'):('workflow','workflow_cases'),
      ('operations','transactions','economic_event_id'):('operations','economic_events'),
      ('treasury','bank_transactions','bank_account_id'):('treasury','bank_accounts'),
    }
    return mapping.get((schema,table,col))

sql=[]
sql += ['-- NODALTRA Accounting OS — generated schema baseline', '-- Status: development migration; requires execution and review against PostgreSQL before production.', 'BEGIN;', 'CREATE EXTENSION IF NOT EXISTS pgcrypto;', 'CREATE EXTENSION IF NOT EXISTS citext;']
schemas=sorted({s for s,t in tables})
for s in schemas: sql.append(f'CREATE SCHEMA IF NOT EXISTS {q(s)};')
# Create tables without foreign keys first; all constraints added after table creation.
for (s,t),items in tables.items():
    columns=[r for k,r in items if k=='__column__']
    cons=[r for k,r in items if k=='__constraint__']
    defs=[]
    for r in columns:
        col=r['column_or_constraint']; typ=r['sql_type']; null=r['nullability']; rel=r['relation_or_constraint']
        if col=='id' and typ=='uuid':
            defs.append(f'{q(col)} uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY')
            continue
        dflt=default_sql(rel,typ)
        d=f'{q(col)} {typ}'
        if null=='NOT NULL': d+=' NOT NULL'
        if dflt: d+=' DEFAULT '+dflt
        if col=='updated_at' and typ=='timestamptz' and not dflt: d+=' DEFAULT now()'
        defs.append(d)
        if rel=='CHECK > 0': defs.append(f'CONSTRAINT {q(safe_name("ck_"+t+"_"+col+"_positive"))} CHECK ({q(col)} > 0)')
        elif rel=='CHECK >= 0': defs.append(f'CONSTRAINT {q(safe_name("ck_"+t+"_"+col+"_nonnegative"))} CHECK ({q(col)} >= 0)')
        elif rel=='CHECK 0..1': defs.append(f'CONSTRAINT {q(safe_name("ck_"+t+"_"+col+"_range"))} CHECK ({q(col)} >= 0 AND {q(col)} <= 1)')
        elif rel=='CHECK ends_on >= starts_on': defs.append('CONSTRAINT '+q(safe_name('ck_'+t+'_date_range'))+' CHECK ("ends_on" IS NULL OR "ends_on" >= "starts_on")')
        elif rel=='CHECK' and col in ('status','verification_status','review_status','consent_status','lifecycle','employment_status'):
            vals=[x.strip() for x in r['description'].split(',') if x.strip()]
            if len(vals)>1 and len(vals)<20 and all(re.fullmatch(r'[a-zA-Z_ ]+',v) for v in vals):
                literal=', '.join("'"+v.replace("'","''")+"'" for v in vals)
                defs.append(f'CONSTRAINT {q(safe_name("ck_"+t+"_"+col+"_values"))} CHECK ({q(col)} IN ({literal}))')
    for cr in cons:
        expr=cr['column_or_constraint']
        # Dictionary carries a few table-level SQL constraints as complete expressions.
        if expr.upper().startswith('UNIQUE('):
            inner=expr[7:-1]
            defs.append(f'CONSTRAINT {q(safe_name("uq_"+t+"_"+inner.replace(",","_")))} UNIQUE ({", ".join(q(x.strip()) for x in inner.split(","))})')
        elif expr.upper().startswith('CHECK'):
            defs.append(f'CONSTRAINT {q(safe_name("ck_"+t+"_explicit"))} {expr}')
    if any(r['column_or_constraint']=='organization_id' for r in columns):
        defs.append(f'CONSTRAINT {q(safe_name("uq_"+t+"_organization_id"))} UNIQUE ("organization_id", "id")')
    sql.append(f'CREATE TABLE IF NOT EXISTS {q(s)}.{q(t)} (\n  '+',\n  '.join(defs)+'\n);')
# Foreign keys after all tables exist.
for (s,t),items in tables.items():
    columns=[r for k,r in items if k=='__column__']
    child_has_org=any(r['column_or_constraint']=='organization_id' for r in columns)
    colnames={r['column_or_constraint'] for r in columns}
    for r in columns:
        rel=r['relation_or_constraint']
        if not rel.startswith('FK') and rel!='Self FK': continue
        col=r['column_or_constraint']; target=fk_target(rel,s,t,col)
        if not target: continue
        ts,tt=target
        parent_items=tables.get((ts,tt),[])
        parent_cols={x['column_or_constraint'] for k,x in parent_items if k=='__column__'}
        if 'id' not in parent_cols: continue
        composite=child_has_org and 'organization_id' in parent_cols and col!='organization_id'
        if composite:
            src='("organization_id", '+q(col)+')'
            dest='("organization_id", "id")'
        else:
            src='('+q(col)+')'; dest='("id")'
        cname=safe_name(f'fk_{t}_{col}_{tt}')
        sql.append(f'ALTER TABLE {q(s)}.{q(t)} ADD CONSTRAINT {q(cname)} FOREIGN KEY {src} REFERENCES {q(ts)}.{q(tt)} {dest} DEFERRABLE INITIALLY IMMEDIATE;')
# Add business uniqueness and useful indexes.
unique_defs={
('tenancy','legal_entities'):[('uq_legal_entity_rfc','organization_id,rfc')],
('config','accounting_periods'):[('uq_period_entity_code','legal_entity_id,period_code')],
('master','counterparties'):[('uq_counterparty_rfc','organization_id,counterparty_type,rfc')],
('accounting','chart_accounts'):[('uq_account_entity_code','legal_entity_id,account_code')],
('accounting','journal_entries'):[('uq_journal_entity_number','legal_entity_id,entry_number'),('uq_journal_posting_key','organization_id,posting_key')],
('accounting','journal_lines'):[('uq_journal_line_number','journal_entry_id,line_no')],
('operations','transactions'):[('uq_transaction_idempotency','organization_id,idempotency_key')],
('treasury','bank_transactions'):[('uq_bank_dedupe','bank_account_id,dedupe_key')],
('assets','fixed_assets'):[('uq_asset_tag','legal_entity_id,asset_tag')],
('payroll','employees'):[('uq_employee_number','legal_entity_id,employee_number')],
('decision','decision_cases'):[('uq_decision_number','legal_entity_id,case_number')],
('governance','rule_definitions'):[('uq_rule_key','organization_id,rule_key')],
('governance','module_contracts'):[('uq_module_contract_version','module_key,contract_version')],
('config','module_configurations'):[('uq_module_config_version','legal_entity_id,module_key,configuration_key,version_number')],
('budget','budgets'):[('uq_budget_version','legal_entity_id,budget_code,fiscal_year,version_number')],
}
for (s,t),defs in unique_defs.items():
    if (s,t) not in tables: continue
    for name,cols in defs:
        # partial RFC index for counterparties handled separately
        if name=='uq_counterparty_rfc':
            sql.append(f'CREATE UNIQUE INDEX IF NOT EXISTS {q(name)} ON {q(s)}.{q(t)} (organization_id,counterparty_type,rfc) WHERE rfc IS NOT NULL;')
        elif name=='uq_journal_posting_key':
            sql.append(f'CREATE UNIQUE INDEX IF NOT EXISTS {q(name)} ON {q(s)}.{q(t)} (organization_id,posting_key) WHERE posting_key IS NOT NULL;')
        else:
            sql.append(f'CREATE UNIQUE INDEX IF NOT EXISTS {q(name)} ON {q(s)}.{q(t)} ({cols});')
# High-value indexes.
for (s,t),items in tables.items():
    cols={r['column_or_constraint'] for k,r in items if k=='__column__'}
    if 'organization_id' in cols:
        sql.append(f'CREATE INDEX IF NOT EXISTS {q(safe_name("ix_"+t+"_org_created"))} ON {q(s)}.{q(t)} (organization_id, created_at DESC) WHERE created_at IS NOT NULL;')
    for col in ('status','legal_entity_id','period_id','transaction_id','participant_id','due_at','effective_from'):
        if col in cols:
            sql.append(f'CREATE INDEX IF NOT EXISTS {q(safe_name("ix_"+t+"_"+col))} ON {q(s)}.{q(t)} ({q(col)});')
# RLS fail-closed policy on every organization-owned table.
sql += ['-- RLS: organization context must be set by trusted API after token validation.', '''CREATE OR REPLACE FUNCTION platform.current_organization_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.organization_id', true), '')::uuid
$$;''', '''CREATE OR REPLACE FUNCTION platform.current_user_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid
$$;''', 'CREATE SCHEMA IF NOT EXISTS platform;']
# Above function schema is platform; create schema needs to precede function. Reorder safely.
sql=[line for line in sql if line!='CREATE SCHEMA IF NOT EXISTS platform;']
sql.insert(5,'CREATE SCHEMA IF NOT EXISTS platform;')
# ensure platform function location okay
for (s,t),items in tables.items():
    cols={r['column_or_constraint'] for k,r in items if k=='__column__'}
    if 'organization_id' in cols:
        policy=safe_name(f'org_scope_{t}')
        sql += [f'ALTER TABLE {q(s)}.{q(t)} ENABLE ROW LEVEL SECURITY;',f'ALTER TABLE {q(s)}.{q(t)} FORCE ROW LEVEL SECURITY;',f'DROP POLICY IF EXISTS {q(policy)} ON {q(s)}.{q(t)};',f'CREATE POLICY {q(policy)} ON {q(s)}.{q(t)} USING (organization_id = platform.current_organization_id()) WITH CHECK (organization_id = platform.current_organization_id());']
# Accounting invariants and posting function.
sql += ['''
CREATE OR REPLACE FUNCTION accounting.assert_journal_entry_balanced(p_entry_id uuid, p_org_id uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_debit numeric(20,6); v_credit numeric(20,6); v_count integer;
BEGIN
  SELECT COALESCE(SUM(debit),0), COALESCE(SUM(credit),0), COUNT(*)
    INTO v_debit, v_credit, v_count
    FROM accounting.journal_lines
   WHERE journal_entry_id = p_entry_id AND organization_id = p_org_id;
  IF v_count < 2 OR v_debit <> v_credit OR v_debit = 0 THEN
    RAISE EXCEPTION 'Unbalanced or incomplete journal entry %: debit %, credit %, lines %', p_entry_id, v_debit, v_credit, v_count
      USING ERRCODE = '23514';
  END IF;
  IF EXISTS (
    SELECT 1 FROM accounting.journal_lines jl
    JOIN accounting.journal_entries je ON je.id=jl.journal_entry_id AND je.organization_id=jl.organization_id
    WHERE jl.journal_entry_id=p_entry_id AND jl.organization_id=p_org_id
      AND jl.currency_code <> je.currency_code
  ) THEN
    RAISE EXCEPTION 'Journal line functional currency differs from journal header currency' USING ERRCODE = '23514';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION accounting.guard_posted_journal()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_status text; v_entry_id uuid; v_org_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'journal_entries' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Journal entries cannot be deleted; use reversal/correction.' USING ERRCODE='55000';
    END IF;
    IF TG_OP = 'INSERT' AND NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'Journal entries must be inserted as draft and advanced through controlled functions.' USING ERRCODE='55000';
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.status = 'posted' THEN
      RAISE EXCEPTION 'Posted journal entries are immutable; use reversal/correction.' USING ERRCODE='55000';
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.status = 'approved' AND (NEW.status <> 'posted' OR (to_jsonb(NEW) - 'status' - 'posted_at' - 'posted_by') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'posted_at' - 'posted_by')) THEN
      RAISE EXCEPTION 'Approved journal content is immutable; only controlled posting is allowed.' USING ERRCODE='55000';
    END IF;
    IF NEW.status = 'posted' THEN
      IF NOT EXISTS (SELECT 1 FROM config.accounting_periods p WHERE p.id=NEW.period_id AND p.organization_id=NEW.organization_id AND p.status='open') THEN
        RAISE EXCEPTION 'Accounting period is not open' USING ERRCODE='23514';
      END IF;
      PERFORM accounting.assert_journal_entry_balanced(NEW.id, NEW.organization_id);
    END IF;
    RETURN NEW;
  ELSE
    IF TG_OP = 'DELETE' THEN
      v_entry_id := OLD.journal_entry_id; v_org_id := OLD.organization_id;
    ELSE
      v_entry_id := NEW.journal_entry_id; v_org_id := NEW.organization_id;
    END IF;
    SELECT status INTO v_status FROM accounting.journal_entries
     WHERE id=v_entry_id AND organization_id=v_org_id;
    IF v_status IN ('approved','posted') THEN
      RAISE EXCEPTION 'Lines of an approved/posted journal are immutable; use a new correction entry.' USING ERRCODE='55000';
    END IF;
    IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
END $$;

DROP TRIGGER IF EXISTS trg_guard_posted_journal ON accounting.journal_entries;
CREATE TRIGGER trg_guard_posted_journal BEFORE INSERT OR UPDATE OR DELETE ON accounting.journal_entries
FOR EACH ROW EXECUTE FUNCTION accounting.guard_posted_journal();
DROP TRIGGER IF EXISTS trg_guard_posted_journal_lines ON accounting.journal_lines;
CREATE TRIGGER trg_guard_posted_journal_lines BEFORE INSERT OR UPDATE OR DELETE ON accounting.journal_lines
FOR EACH ROW EXECUTE FUNCTION accounting.guard_posted_journal();

CREATE OR REPLACE FUNCTION accounting.approve_journal_entry(p_entry_id uuid, p_org_id uuid, p_approver_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_transaction_id uuid; v_state text; v_workflow_case_id uuid;
BEGIN
  IF platform.current_organization_id() IS DISTINCT FROM p_org_id OR NULLIF(current_setting('app.user_id', true), '')::uuid IS DISTINCT FROM p_approver_id THEN
    RAISE EXCEPTION 'Organization or actor context mismatch' USING ERRCODE='42501';
  END IF;
  SELECT transaction_id INTO v_transaction_id FROM accounting.journal_entries
   WHERE id=p_entry_id AND organization_id=p_org_id AND status='draft' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Draft journal not found' USING ERRCODE='P0002'; END IF;
  SELECT id, state INTO v_workflow_case_id, v_state FROM workflow.workflow_cases
   WHERE transaction_id=v_transaction_id AND organization_id=p_org_id
   ORDER BY started_at DESC LIMIT 1;
  IF v_state IS NULL OR v_state NOT IN ('approved','completed') THEN
    RAISE EXCEPTION 'Workflow approval is incomplete' USING ERRCODE='23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM workflow.approvals a WHERE a.workflow_case_id=v_workflow_case_id AND a.organization_id=p_org_id AND a.approver_user_id=p_approver_id AND a.decision='approved') THEN
    RAISE EXCEPTION 'Approver is not recorded in the approved workflow' USING ERRCODE='42501';
  END IF;
  IF EXISTS (
    SELECT 1 FROM (
      SELECT DISTINCT ON (checkpoint_key) checkpoint_key,status
        FROM controls.validation_runs
       WHERE transaction_id=v_transaction_id AND organization_id=p_org_id
       ORDER BY checkpoint_key, executed_at DESC
    ) latest WHERE latest.status IN ('review','block')
  ) THEN
    RAISE EXCEPTION 'Transaction has unresolved REVIEW/BLOCK checkpoints' USING ERRCODE='23514';
  END IF;
  PERFORM accounting.assert_journal_entry_balanced(p_entry_id,p_org_id);
  UPDATE accounting.journal_entries
     SET status='approved', approved_by=p_approver_id, approved_at=now()
   WHERE id=p_entry_id AND organization_id=p_org_id AND status='draft';
END $$;

CREATE OR REPLACE FUNCTION accounting.post_journal_entry(p_entry_id uuid, p_org_id uuid, p_actor_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_period_id uuid; v_status text; v_entity_id uuid; v_transaction_id uuid; v_entry_date date; v_required jsonb; v_decision_case_id uuid;
BEGIN
  IF platform.current_organization_id() IS DISTINCT FROM p_org_id OR NULLIF(current_setting('app.user_id', true), '')::uuid IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'Organization or actor context mismatch' USING ERRCODE='42501';
  END IF;
  SELECT period_id, status, legal_entity_id, transaction_id, entry_date, decision_case_id
    INTO v_period_id, v_status, v_entity_id, v_transaction_id, v_entry_date, v_decision_case_id
    FROM accounting.journal_entries
   WHERE id=p_entry_id AND organization_id=p_org_id
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Journal entry not found in organization scope' USING ERRCODE='P0002'; END IF;
  IF v_status <> 'approved' THEN RAISE EXCEPTION 'Journal entry must pass approve_journal_entry before posting' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS (SELECT 1 FROM config.accounting_periods WHERE id=v_period_id AND organization_id=p_org_id AND legal_entity_id=v_entity_id AND status='open' AND v_entry_date BETWEEN starts_on AND ends_on) THEN
    RAISE EXCEPTION 'Accounting period is not open or entry date is outside the period' USING ERRCODE='23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM operations.transactions t WHERE t.id=v_transaction_id AND t.organization_id=p_org_id AND t.legal_entity_id=v_entity_id AND t.status='approved') THEN
    RAISE EXCEPTION 'Source transaction is not approved' USING ERRCODE='23514';
  END IF;
  SELECT required_checkpoints INTO v_required FROM workflow.workflow_cases
   WHERE transaction_id=v_transaction_id AND organization_id=p_org_id AND state IN ('approved','completed')
   ORDER BY started_at DESC LIMIT 1;
  IF v_required IS NULL OR jsonb_array_length(v_required)=0 THEN RAISE EXCEPTION 'Approved workflow and non-empty checkpoint policy not found' USING ERRCODE='23514'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements_text(v_required) req(checkpoint_key)
     WHERE NOT EXISTS (
       SELECT 1 FROM controls.validation_runs vr
        WHERE vr.transaction_id=v_transaction_id AND vr.organization_id=p_org_id
          AND vr.checkpoint_key=req.checkpoint_key
          AND vr.status IN ('pass','warn','not_applicable')
          AND vr.executed_at=(SELECT MAX(vr2.executed_at) FROM controls.validation_runs vr2
                              WHERE vr2.transaction_id=v_transaction_id AND vr2.organization_id=p_org_id
                                AND vr2.checkpoint_key=req.checkpoint_key)
     )
  ) THEN RAISE EXCEPTION 'One or more required checkpoints are missing or not passing' USING ERRCODE='23514'; END IF;
  IF EXISTS (
    SELECT 1 FROM controls.validation_runs vr
     WHERE vr.transaction_id=v_transaction_id AND vr.organization_id=p_org_id
       AND vr.status IN ('review','block')
       AND vr.executed_at=(SELECT MAX(vr2.executed_at) FROM controls.validation_runs vr2
                            WHERE vr2.transaction_id=vr.transaction_id AND vr2.organization_id=vr.organization_id
                              AND vr2.checkpoint_key=vr.checkpoint_key)
  ) THEN RAISE EXCEPTION 'Latest checkpoint results contain REVIEW/BLOCK' USING ERRCODE='23514'; END IF;
  IF v_decision_case_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM decision.decision_cases d WHERE d.id=v_decision_case_id AND d.organization_id=p_org_id
      AND d.status='decided' AND d.decision_code IN ('approve','select_alternative')
  ) THEN RAISE EXCEPTION 'Required professional decision is not approved' USING ERRCODE='23514'; END IF;
  PERFORM accounting.assert_journal_entry_balanced(p_entry_id,p_org_id);
  UPDATE accounting.journal_entries SET status='posted', posted_at=now(), posted_by=p_actor_id WHERE id=p_entry_id AND organization_id=p_org_id;
  UPDATE operations.transactions SET status='posted' WHERE id=v_transaction_id AND organization_id=p_org_id AND status='approved';
END $$;
''', 'COMMIT;']
migration_text='\n\n'.join(sql)+'\n'
migration_text=migration_text.replace('SET search_path = pg_catalog, public AS $$','SET search_path = pg_catalog, pg_temp AS $$')
revoke_sql='\n'.join([
 'REVOKE ALL ON FUNCTION accounting.assert_journal_entry_balanced(uuid,uuid) FROM PUBLIC;',
 'REVOKE ALL ON FUNCTION accounting.guard_posted_journal() FROM PUBLIC;',
 'REVOKE ALL ON FUNCTION accounting.approve_journal_entry(uuid,uuid,uuid) FROM PUBLIC;',
 'REVOKE ALL ON FUNCTION accounting.post_journal_entry(uuid,uuid,uuid) FROM PUBLIC;'])
migration_text=migration_text.replace('\n\nCOMMIT;','\n\n'+revoke_sql+'\n\nCOMMIT;')
(ROOT/'migrations'/'0001_full_schema.sql').write_text(migration_text,encoding='utf-8')
print('generated migration statements',len(sql),'tables',len(tables),'size', (ROOT/'migrations'/'0001_full_schema.sql').stat().st_size)
