import csv, os, yaml, json, re, hashlib
from collections import defaultdict
BASE=os.path.dirname(__file__)

def readcsv(rel):
    with open(os.path.join(BASE,rel),encoding='utf-8-sig',newline='') as f: return list(csv.DictReader(f))
def writecsv(rel,rows,fields=None):
    if fields is None: fields=list(rows[0].keys()) if rows else []
    with open(os.path.join(BASE,rel),'w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(rows)

# 1) Give every operational task its own acceptance-test ID.
tasks=readcsv('task_catalog.csv')
for i,row in enumerate(tasks,1):
    row['acceptance_test_id']=f'AT-TASK-{i:03d}'
writecsv('task_catalog.csv',tasks)

# 2) Give every control its own directly traceable automated test.
controls=readcsv('control_matrix.csv')
for i,row in enumerate(controls,1):
    row['automated_test_id']=f'AT-CONTROL-{i:03d}'
writecsv('control_matrix.csv',controls)

# 3) Create test cases for every task and control while preserving high-level scenarios.
base_tests=readcsv('tests/acceptance_scenarios.csv')
tests=list(base_tests)
for i,t in enumerate(tasks,1):
    mode=t.get('automation_mode','AUTOMATED')
    release='true' if ('HUMAN_DECISION_GATE' in mode or 'CRITICAL' in t.get('task','').upper()) else 'false'
    tests.append({
        'test_id':t['acceptance_test_id'], 'area':t['domain'],
        'scenario':f"Task {t['task_id']}: {t['task']}",
        'setup':f"Entidad legal y periodo configurados; entrada disponible: {t['trigger_input']}; reglas y permisos versionados.",
        'action':f"Ejecutar tarea {t['task_id']} en módulo {t['module_id']}: {t['automation']}",
        'expected_result':f"Se produce '{t['output']}' con controles {t['control_ids']}; la ejecución conserva actor, fuente, versiones, trace_id y estado. Si se requiere criterio profesional, se genera un caso Decision Workbench y no se ejecuta sin autorización.",
        'test_type':'E2E', 'module_id':t['module_id'], 'release_blocking':release,
        'task_id':t['task_id'], 'control_id':'', 'assertions':'Output contract; lineage; idempotency; checkpoint policy; human gate when applicable'
    })
for i,c in enumerate(controls,1):
    tests.append({
        'test_id':c['automated_test_id'], 'area':c['module_id'],
        'scenario':f"Control {c['control_id']}: {c['risk_or_error']}",
        'setup':f"Preparar escenario negativo con causa raíz: {c['root_cause']}",
        'action':f"Ejecutar control {c['control_id']} incluyendo prevención, detección y resolución simulada.",
        'expected_result':f"Prevención: {c['preventive_control']} Detección: {c['detective_control']} Corrección: {c['corrective_action']} Evidencia: {c['evidence_required']}",
        'test_type':'INTEGRATION', 'module_id':c['module_id'],
        'release_blocking':'true' if c['severity'].upper() in ('CRITICAL','HIGH') else 'false',
        'task_id':'', 'control_id':c['control_id'],
        'assertions':'Expected checkpoint state; no prohibited transition; exception created when required; evidence retained; correction independently verified'
    })
# De-duplicate test IDs keeping the last task/control mapping only if duplicates in originals are absent.
seen={}
for t in tests:
    if t['test_id'] in seen:
        raise ValueError(f"Duplicate test ID: {t['test_id']}")
    seen[t['test_id']]=t
fields=['test_id','area','scenario','setup','action','expected_result','test_type','module_id','release_blocking','task_id','control_id','assertions']
writecsv('tests/acceptance_scenarios.csv',tests,fields)

# 4) Module contracts map explicitly to their task tests and module-level acceptance suites.
contracts_path=os.path.join(BASE,'contracts/module-contracts.yaml')
obj=yaml.safe_load(open(contracts_path,encoding='utf-8'))
for contract in obj['contracts']:
    mid=contract['module_key']
    task_tests=[t['acceptance_test_id'] for t in tasks if t['module_id']==mid]
    control_tests=[c['automated_test_id'] for c in controls if c['module_id']==mid]
    contract['task_test_ids']=task_tests
    contract['control_test_ids']=control_tests
    contract['acceptance_suite']=f"tests/acceptance_scenarios.csv?module_id={mid}"
    contract['human_decision_gates']=contract.get('human_decision_gates',[])
with open(contracts_path,'w',encoding='utf-8') as f: yaml.safe_dump(obj,f,sort_keys=False,allow_unicode=True,width=110)

# 5) Make the JSON Schema match the actual module-contract shape.
module_schema={
  '$schema':'https://json-schema.org/draft/2020-12/schema',
  'title':'NODALTRA Module Contract', 'type':'object',
  'required':['module_key','name','version','domain','purpose','inputs','outputs','dependencies','invariants','required_checkpoints','acceptance_suite','task_test_ids','control_test_ids','status'],
  'properties':{
    'module_key':{'type':'string','pattern':'^M[0-9]{2}$'},'name':{'type':'string','minLength':1},
    'version':{'type':'string','pattern':'^[0-9]+\\.[0-9]+\\.[0-9]+-(draft|rc[0-9]+|approved)$'},
    'domain':{'type':'string'},'purpose':{'type':'string','minLength':1},
    'inputs':{'type':'array','items':{'type':'string'}},'outputs':{'type':'array','items':{'type':'string'}},
    'dependencies':{'type':'array','items':{'type':'string'}},'invariants':{'type':'array','items':{'type':'string'}},
    'accountable_owner':{'type':'string'},'required_checkpoints':{'type':'array','items':{'type':'string'}},
    'human_decision_gates':{'type':'array','items':{'type':'string'}},'acceptance_suite':{'type':'string'},
    'task_test_ids':{'type':'array','items':{'type':'string'}},'control_test_ids':{'type':'array','items':{'type':'string'}},
    'status':{'enum':['SPECIFIED_NOT_IMPLEMENTED','IMPLEMENTED','TESTING','ACCEPTED','PRODUCTION_APPROVED']}
  },'additionalProperties':False
}
json.dump(module_schema,open(os.path.join(BASE,'contracts/module-contract.schema.json'),'w',encoding='utf-8'),ensure_ascii=False,indent=2)

# 6) Create traceability map: task->module->controls->tests.
with open(os.path.join(BASE,'task_control_test_traceability.csv'),'w',encoding='utf-8-sig',newline='') as f:
    fields=['task_id','task','module_id','acceptance_test_id','control_ids','responsible_role','automation_mode','human_decision_gate']
    w=csv.DictWriter(f,fieldnames=fields);w.writeheader()
    for t in tasks:
        w.writerow({k:t.get(k,'') for k in fields})

# 7) Source-to-rule mapping baseline. This is an implementation index, not legal advice.
# (existing regulatory_sources.csv remains the authority registry)

print('tasks',len(tasks),'controls',len(controls),'test_scenarios',len(tests),'modules',len(obj['contracts']))
