from pathlib import Path
import yaml,csv,json
B=Path('/mnt/data/NODALTRA_Accounting_OS_Blueprint_v2')
# Update module contract task/control test links from canonical catalogs
read=lambda fn:list(csv.DictReader(open(B/fn,encoding='utf-8-sig')))
tasks=read('task_catalog.csv'); controls=read('control_matrix.csv')
mp={}
for t in tasks: mp.setdefault(t['module_id'],{'task_test_ids':[],'control_test_ids':[]})['task_test_ids'].append(t['acceptance_test_id'])
for c in controls: mp.setdefault(c['module_id'],{'task_test_ids':[],'control_test_ids':[]})['control_test_ids'].append(c['automated_test_id'])
p=B/'contracts/module-contracts.yaml'; data=yaml.safe_load(open(p,encoding='utf-8'))
for c in data['contracts']:
    m=mp.get(c['module_key'],{'task_test_ids':[],'control_test_ids':[]})
    c['task_test_ids']=sorted(set(m['task_test_ids']))
    c['control_test_ids']=sorted(set(m['control_test_ids']))
with open(p,'w',encoding='utf-8') as f: yaml.safe_dump(data,f,sort_keys=False,allow_unicode=True,width=110)

# Add missing internal API contracts for the domains with recently expanded tasks
p=B/'contracts/openapi.yaml'; spec=yaml.safe_load(open(p,encoding='utf-8'))

def add(path,method,opid,desc,body_schema='GenericCommand',status='202'):
    params=[]
    # all {parameter} placeholders must be declared
    import re
    for param in re.findall(r'\{([^}]+)\}',path):
        params.append({'in':'path','name':param,'required':True,'schema':{'type':'string','format':'uuid'}})
    operation={
      'operationId':opid,
      'description':desc,
      'parameters':params,
      'responses':{
        status:{'description':'Accepted for validation/workflow processing'},
        '400':{'description':'Malformed request'},
        '403':{'description':'Actor or entity scope denied'},
        '409':{'description':'Conflicting state, stale version or idempotency conflict'},
        '422':{'description':'Business rule or schema validation failed'}
      }
    }
    if method.lower() in ('post','patch','put'):
        operation['requestBody']={'required':True,'content':{'application/json':{'schema':{'$ref':f'#/components/schemas/{body_schema}'}}}}
    spec['paths'].setdefault(path,{})[method.lower()]=operation

add('/counterparties/{counterpartyId}/change-requests','post','createCounterpartyChangeRequest','Submit an evidence-backed, versioned change to critical counterparty data; high-risk fields require independent approval.','GenericCommand')
add('/counterparties/{counterpartyId}/versions','get','listCounterpartyProfileVersions','List effective-dated counterparty profile versions and provenance.')
add('/documents/{documentId}/link','post','linkDocumentToEconomicEvent','Link verified evidence to an economic event; ambiguous or cross-entity links are blocked.','GenericCommand')
add('/data-requests/{requestId}/assign','post','assignDataRequestOwner','Assign a missing-data request to an authorized owner within the participant and entity scope.','GenericCommand')
add('/data-requests/{requestId}/complete','post','completeDataRequest','Submit or accept a response to a data request and resume its workflow only after validation.','GenericCommand')
add('/workflows/{workflowId}/transitions','post','executeWorkflowTransition','Apply an allowlisted state transition only after preconditions, checkpoints, approval policy and idempotency validation.','GenericCommand')
add('/subledgers/reconciliations','post','runSubledgerReconciliation','Reconcile AR/AP balances to general-ledger control accounts by entity, currency and period.','GenericCommand')
add('/subledgers/{subledgerType}/applications','post','createSubledgerApplication','Apply a partial payment, credit note or adjustment to eligible open items with balance and counterparty checks.','GenericCommand')
# update module endpoint groups where applicable
for module,paths in {
 'M02':['/counterparties/{counterpartyId}/change-requests','/counterparties/{counterpartyId}/versions'],
 'M05':['/documents/{documentId}/link'],
 'M06':['/data-requests/{requestId}/assign','/data-requests/{requestId}/complete'],
 'M08':['/workflows/{workflowId}/transitions'],
 'M12':['/subledgers/reconciliations','/subledgers/{subledgerType}/applications']
}.items():
    groups=spec.setdefault('x-module-endpoint-groups',{})
    old=groups.get(module,[])
    if isinstance(old,list): groups[module]=sorted(set(old+paths))
    elif isinstance(old,dict): old['paths']=sorted(set(old.get('paths',[])+paths)); groups[module]=old
with open(p,'w',encoding='utf-8') as f: yaml.safe_dump(spec,f,sort_keys=False,allow_unicode=True,width=110)
print('contracts updated',len(data['contracts']),'paths',len(spec['paths']))
