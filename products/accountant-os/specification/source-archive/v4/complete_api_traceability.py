from pathlib import Path
import yaml
B=Path('/mnt/data/NODALTRA_Accounting_OS_Blueprint_v2')
p=B/'contracts/module-contracts.yaml'; d=yaml.safe_load(open(p,encoding='utf-8'))
mp={
'M02':['/counterparties/{counterpartyId}/change-requests','/counterparties/{counterpartyId}/versions'],
'M05':['/documents/{documentId}/link'],
'M06':['/data-requests/{requestId}/assign','/data-requests/{requestId}/complete'],
'M07':['/transactions/{transactionId}/complete','/exceptions/{exceptionId}/resolve'],
'M08':['/workflows/{workflowId}/transitions'],
'M12':['/subledgers/reconciliations','/subledgers/{subledgerType}/applications'],
'M13':['/treasury/reconciliations/{reconciliationId}/resolve-match'],
'M21':['/exceptions/{exceptionId}/reopen']
}
for c in d['contracts']:
 c['api_routes']=sorted(set(c.get('api_routes',[])+mp.get(c['module_key'],[])))
with open(p,'w',encoding='utf-8') as f: yaml.safe_dump(d,f,sort_keys=False,allow_unicode=True,width=110)
# Rebuild endpoint groups from canonical contract source so path -> module has a single source of truth.
openp=B/'contracts/openapi.yaml'; o=yaml.safe_load(open(openp,encoding='utf-8'))
groups={c['module_key']:sorted(set(c.get('api_routes',[]))) for c in d['contracts']}
o['x-module-endpoint-groups']=groups
with open(openp,'w',encoding='utf-8') as f: yaml.safe_dump(o,f,sort_keys=False,allow_unicode=True,width=110)
print('mapped routes',sum(len(c.get('api_routes',[])) for c in d['contracts']),'unique',len({p for c in d['contracts'] for p in c.get('api_routes',[])}),'paths',len(o['paths']))
