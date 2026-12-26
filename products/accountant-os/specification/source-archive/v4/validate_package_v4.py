import os,csv,json,yaml,re,collections,sys
from jsonschema import Draft202012Validator
B=os.path.dirname(__file__)
def readcsv(p): return list(csv.DictReader(open(os.path.join(B,p),encoding='utf-8-sig',newline='')))
errs=[]; notes=[]
# CSV counts and IDs
mods=readcsv('module_catalog.csv'); tasks=readcsv('task_catalog.csv'); ctrls=readcsv('control_matrix.csv'); tests=readcsv('tests/acceptance_scenarios.csv'); dd=readcsv('schemas/data_dictionary.csv')
modids={r['module_id'] for r in mods}; controlids={r['control_id'] for r in ctrls}; testids={r['test_id'] for r in tests}
if len(modids)!=len(mods): errs.append('module_id duplicate')
if len({r['task_id'] for r in tasks})!=len(tasks): errs.append('task_id duplicate')
if len({r['control_id'] for r in ctrls})!=len(ctrls): errs.append('control_id duplicate')
if len(testids)!=len(tests): errs.append('test_id duplicate')
for t in tasks:
 if t['module_id'] not in modids: errs.append(f"Task {t['task_id']} missing module {t['module_id']}")
 if t['acceptance_test_id'] not in testids: errs.append(f"Task {t['task_id']} missing test {t['acceptance_test_id']}")
 for x in filter(None,t['control_ids'].split(';')):
  if x not in controlids: errs.append(f"Task {t['task_id']} missing control {x}")
for c in ctrls:
 if c['module_id'] not in modids: errs.append(f"Control {c['control_id']} missing module {c['module_id']}")
 if c['automated_test_id'] not in testids: errs.append(f"Control {c['control_id']} missing test {c['automated_test_id']}")
# data dictionary uniqueness
keys=[(r['schema'],r['table'],r['column_or_constraint']) for r in dd]
if len(keys)!=len(set(keys)): errs.append('data dictionary duplicate key')
tables=collections.defaultdict(set)
for r in dd:
 if r['sql_type']!='constraint': tables[r['schema']+'.'+r['table']].add(r['column_or_constraint'])
# YAML
for f in ['contracts/openapi.yaml','contracts/module-contracts.yaml','contracts/event-types.yaml','contracts/ruleset-template.yaml']:
 try: yaml.safe_load(open(os.path.join(B,f),encoding='utf-8'))
 except Exception as e: errs.append(f'{f} YAML parse: {e}')
# JSON Schemas
for f in os.listdir(os.path.join(B,'contracts')):
 if f.endswith('.schema.json'):
  try:
   schema=json.load(open(os.path.join(B,'contracts',f),encoding='utf-8'))
   Draft202012Validator.check_schema(schema)
  except Exception as e: errs.append(f'{f} invalid JSON Schema: {e}')
# Validate per-record task/control contracts with their JSON Schemas.
for file_name, schema_name, rows, id_field in [
 ('task_catalog.csv','task.schema.json',tasks,'task_id'),
 ('control_matrix.csv','control.schema.json',ctrls,'control_id')
]:
 schema=json.load(open(os.path.join(B,'contracts',schema_name),encoding='utf-8'))
 v=Draft202012Validator(schema)
 for row in rows:
  for e in v.iter_errors(row): errs.append(f"{file_name} {row[id_field]} schema: {e.message}")
# Validate module contracts
mc=json.load(open(os.path.join(B,'contracts/module-contract.schema.json'),encoding='utf-8'))
validator=Draft202012Validator(mc)
co=yaml.safe_load(open(os.path.join(B,'contracts/module-contracts.yaml'),encoding='utf-8'))['contracts']
for c in co:
 for e in validator.iter_errors(c): errs.append(f"module contract {c.get('module_key')}: {e.message}")
# All API routes referenced by modules exist
api=yaml.safe_load(open(os.path.join(B,'contracts/openapi.yaml'),encoding='utf-8'))
paths=api['paths']
for c in co:
 for path in c.get('api_routes',[]):
  if path not in paths: errs.append(f"module {c['module_key']} references missing API route {path}")
# OpenAPI basic checks
opids=[]
for path,methods in paths.items():
 for method,op in methods.items():
  if method.lower() not in {'get','post','put','patch','delete','options','head','trace'}: continue
  opids.append(op.get('operationId'))
  # all path params declared
  declared={p.get('name') for p in op.get('parameters',[]) if isinstance(p,dict) and p.get('in')=='path'}
  for pname in re.findall(r'\{([^}]+)\}',path):
   if pname not in declared: errs.append(f'OpenAPI {method} {path} misses path parameter {pname}')
  for code,resp in op.get('responses',{}).items():
   allowed={'description','headers','content','links','$ref'}
   if set(resp)-allowed: errs.append(f'OpenAPI invalid response fields {method} {path} {set(resp)-allowed}')
if len(opids)!=len(set(opids)): errs.append('OpenAPI operationId duplicate')
# All API paths must be mapped to exactly one module contract.
route_owners=collections.defaultdict(list)
for c in co:
 for route in c.get('api_routes',[]): route_owners[route].append(c['module_key'])
for route in paths:
 if route not in route_owners: errs.append(f"OpenAPI path has no module owner: {route}")
 if route in route_owners and len(route_owners[route]) != 1: errs.append(f"OpenAPI path has ambiguous module owners: {route} -> {route_owners[route]}")
for route in route_owners:
 if route not in paths: errs.append(f"Module contract references absent route: {route}")
# Event refs
et=yaml.safe_load(open(os.path.join(B,'contracts/event-types.yaml'),encoding='utf-8'))['event_types']
eventids={x['event_type'] for x in et}
if len(eventids)!=len(et): errs.append('event type duplicate')
for c in co:
 for ev in c.get('published_events',[])+c.get('consumed_events',[]):
  if ev not in eventids: errs.append(f"{c['module_key']} missing event {ev}")
# SQL static structural checks
m1=open(os.path.join(B,'migrations/0001_full_schema.sql'),encoding='utf-8').read()
m2=open(os.path.join(B,'migrations/0002_controlled_posting_and_privileges.sql'),encoding='utf-8').read()
m3=open(os.path.join(B,'migrations/0003_continuous_update_intelligence.sql'),encoding='utf-8').read()
m4=open(os.path.join(B,'migrations/0004_business_lifecycle_initialization.sql'),encoding='utf-8').read()
m5=open(os.path.join(B,'migrations/0005_day_zero_requirements_registrations_flows.sql'),encoding='utf-8').read()
all_sql=[m1,m2,m3,m4,m5]
cre=[]
for txt in all_sql:
 cre.extend(re.findall(r'CREATE TABLE IF NOT EXISTS\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\."?([A-Za-z_][A-Za-z0-9_]*)"?\s*\(',txt))
created={s+'.'+t for s,t in cre}
if created!=set(tables):
 errs.append(f'Migration table mismatch: missing {sorted(set(tables)-created)[:10]}, extra {sorted(created-set(tables))[:10]}')
# Parse parenthesis-balanced table blocks across migrations; compare declared columns.
for txt in all_sql:
 for m in re.finditer(r'CREATE TABLE IF NOT EXISTS\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\."?([A-Za-z_][A-Za-z0-9_]*)"?\s*\(',txt):
  start=m.end()-1; depth=0; in_s=False; in_d=False; i=start
  while i<len(txt):
   ch=txt[i]
   if ch=="'" and not in_d:
    if in_s and i+1<len(txt) and txt[i+1]=="'": i+=2; continue
    in_s=not in_s
   elif ch=='"' and not in_s:
    if in_d and i+1<len(txt) and txt[i+1]=='"': i+=2; continue
    in_d=not in_d
   elif not in_s and not in_d:
    if ch=='(': depth+=1
    elif ch==')':
     depth-=1
     if depth==0: break
   i+=1
  s,t=m.group(1),m.group(2); body=txt[start+1:i]
  sqlcols=set(re.findall(r'^\s*(?!CONSTRAINT\b)"?([A-Za-z_][A-Za-z0-9_]*)"?\s+(?!CONSTRAINT)',body,re.M))
  exp=tables[s+'.'+t]
  if sqlcols!=exp:
   errs.append(f'Column mismatch {s}.{t}: missing {sorted(exp-sqlcols)[:8]}, extra {sorted(sqlcols-exp)[:8]}')
# RLS counts and FK targets across all migrations.
rls_tables=set()
for txt in all_sql:
 rls_tables.update(re.findall(r'ALTER TABLE\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\."?([A-Za-z_][A-Za-z0-9_]*)"? ENABLE ROW LEVEL SECURITY',txt))
org_tables={tuple(k.split('.')) for k,v in tables.items() if 'organization_id' in v}
if rls_tables!=org_tables: errs.append(f'RLS table mismatch expected {len(org_tables)} got {len(rls_tables)}')
refs=[]
for txt in all_sql: refs.extend(re.findall(r'REFERENCES\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\."?([A-Za-z_][A-Za-z0-9_]*)"?',txt))
for s,t in refs:
 if s+'.'+t not in created: errs.append(f'Foreign key target absent {s}.{t}')
# SQL simple structure and hardening
for f,txt in [('0001',m1),('0002',m2),('0003',m3),('0004',m4),('0005',m5)]:
 if txt.count('$$')%2: errs.append(f'{f} unbalanced dollar-quote delimiters')
 if txt.count('BEGIN;')!=1 or txt.count('COMMIT;')!=1: errs.append(f'{f} transaction delimiters invalid')
if 'SECURITY DEFINER SET search_path = pg_catalog, pg_temp' not in m1: errs.append('0001 missing secure search_path on security definer functions')
if 'REVOKE ALL ON FUNCTION accounting.post_journal_entry' not in m1: errs.append('0001 missing public execute revocation')
for token in ['platform.assert_actor_membership','decision_required','snapshot_hash','separate_poster','approval_policy_id']:
 if token not in m2: errs.append(f'0002 missing expected control token {token}')
# Check all task/control test IDs and module-level suites
if len(mods)!=28: errs.append(f'Expected 28 modules in v4, got {len(mods)}')
if len(tables)!=145: errs.append(f'Expected 145 tables in v4, got {len(tables)}')
if len(tasks)!=268: errs.append(f'Expected 268 tasks in v4, got {len(tasks)}')
if len(ctrls)!=215: errs.append(f'Expected 215 controls in v4, got {len(ctrls)}')
if len(tests)!=533: errs.append(f'Expected 533 acceptance scenarios in v4, got {len(tests)}')
# Confirm every module has operational task coverage and all contract test references resolve.
covered={r['module_id'] for r in tasks}
for m in mods:
 if m['module_id'] not in covered: errs.append(f"Module {m['module_id']} has no task coverage")
for c in co:
 expected_tasks={r['acceptance_test_id'] for r in tasks if r['module_id']==c['module_key']}
 expected_controls={r['automated_test_id'] for r in ctrls if r['module_id']==c['module_key']}
 if set(c.get('task_test_ids',[])) != expected_tasks: errs.append(f"Module {c['module_key']} task test references incomplete")
 if set(c.get('control_test_ids',[])) != expected_controls: errs.append(f"Module {c['module_key']} control test references incomplete")
# Every task and control has a unique, extant acceptance scenario.
if len({r['acceptance_test_id'] for r in tasks}) != len(tasks): errs.append('Task acceptance test IDs are not unique')
if len({r['automated_test_id'] for r in ctrls}) != len(ctrls): errs.append('Control automated test IDs are not unique')
for t in tasks:
 matches=[x for x in tests if x['test_id']==t['acceptance_test_id'] and x['task_id']==t['task_id']]
 if len(matches)!=1: errs.append(f"Task {t['task_id']} does not have exactly one linked test")
for c in ctrls:
 matches=[x for x in tests if x['test_id']==c['automated_test_id'] and x['control_id']==c['control_id']]
 if len(matches)!=1: errs.append(f"Control {c['control_id']} does not have exactly one linked test")

# M27 update-engine validation
sources=readcsv('updates/update_source_registry.csv')
if len(sources)<20: errs.append('M27 source registry coverage unexpectedly small')
source_ids=[r['source_id'] for r in sources]
if len(source_ids)!=len(set(source_ids)): errs.append('M27 source IDs duplicate')
for s in sources:
 if not s['canonical_url'].startswith('https://') and s['source_id']!='UPDSRC-014' and s['source_id']!='UPDSRC-015' and s['source_id']!='UPDSRC-017' and s['source_id']!='UPDSRC-026' and s['source_id']!='UPDSRC-023' and s['source_id']!='UPDSRC-024': errs.append(f"Source {s['source_id']} missing canonical HTTPS URL or approved dynamic registry")
if not any(r['module_id']=='M27' for r in tasks): errs.append('M27 has no task coverage')
if not any(r['module_id']=='M27' for r in ctrls): errs.append('M27 has no control coverage')

# Summary
print('MODULES',len(mods),'TASKS',len(tasks),'CONTROLS',len(ctrls),'TESTS',len(tests),'TABLES',len(tables),'COLUMNS',sum(len(v) for v in tables.values()),'DATA_DICTIONARY_ROWS',len(dd),'API_PATHS',len(paths),'EVENT_TYPES',len(et),'REGULATORY_SOURCES',len(readcsv('regulatory_sources.csv')))
print('RLS_TABLES',len(rls_tables),'FK_REFERENCES',len(refs),'CREATE_TABLES',len(cre))
for n in notes: print('NOTE',n)
for e in errs: print('ERROR',e)
print('RESULT','PASS' if not errs else 'FAIL')
if errs: sys.exit(1)
