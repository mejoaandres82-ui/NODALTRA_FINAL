import os,csv,yaml,json
B=os.path.dirname(__file__)
api=yaml.safe_load(open(os.path.join(B,'contracts/openapi.yaml'),encoding='utf-8'))
obj=yaml.safe_load(open(os.path.join(B,'contracts/module-contracts.yaml'),encoding='utf-8'))
for c in obj['contracts']:
    c['api_routes']=api.get('x-module-endpoint-groups',{}).get(c['module_key'],[])
    c['data_domains']=[]
    c['published_events']=[]
    c['consumed_events']=[]
with open(os.path.join(B,'contracts/module-contracts.yaml'),'w',encoding='utf-8') as f:
    yaml.safe_dump(obj,f,sort_keys=False,allow_unicode=True,width=110)
# Extend module schema
p=os.path.join(B,'contracts/module-contract.schema.json')
s=json.load(open(p,encoding='utf-8'))
s['required'] += ['api_routes','data_domains','published_events','consumed_events']
s['properties'].update({
 'api_routes':{'type':'array','items':{'type':'string'}},
 'data_domains':{'type':'array','items':{'type':'string'}},
 'published_events':{'type':'array','items':{'type':'string'}},
 'consumed_events':{'type':'array','items':{'type':'string'}}
})
json.dump(s,open(p,'w',encoding='utf-8'),ensure_ascii=False,indent=2)
# Add event subscriptions/publishes for high level module contracts; contracts are extensible and versioned.
# Write schemas for core executable records.
def dump(name,obj): json.dump(obj,open(os.path.join(B,'contracts',name),'w',encoding='utf-8'),ensure_ascii=False,indent=2)
common_uuid={'type':'string','format':'uuid'}
dump('task.schema.json',{
 '$schema':'https://json-schema.org/draft/2020-12/schema','title':'Accounting Task Contract','type':'object',
 'required':['task_id','module_id','trigger_input','automation','output','control_ids','responsible_role','acceptance_test_id','automation_mode','human_decision_gate','lineage_requirement'],
 'properties':{'task_id':{'type':'string'},'module_id':{'type':'string','pattern':'^M[0-9]{2}$'},'trigger_input':{'type':'string'},'automation':{'type':'string'},'output':{'type':'string'},'control_ids':{'type':'string'},'responsible_role':{'type':'string'},'acceptance_test_id':{'type':'string'},'automation_mode':{'type':'string'},'human_decision_gate':{'type':'string'},'lineage_requirement':{'type':'string'}},'additionalProperties':True
})
dump('control.schema.json',{
 '$schema':'https://json-schema.org/draft/2020-12/schema','title':'Control Matrix Record','type':'object',
 'required':['control_id','risk_or_error','root_cause','preventive_control','detective_control','corrective_action','control_owner','severity','automated_test_id','module_id','control_type','evidence_required'],
 'properties':{'control_id':{'type':'string'},'risk_or_error':{'type':'string'},'root_cause':{'type':'string'},'preventive_control':{'type':'string'},'detective_control':{'type':'string'},'corrective_action':{'type':'string'},'control_owner':{'type':'string'},'severity':{'type':'string'},'automated_test_id':{'type':'string'},'module_id':{'type':'string','pattern':'^M[0-9]{2}$'},'control_type':{'type':'string'},'evidence_required':{'type':'string'}},'additionalProperties':True
})
dump('journal-entry.schema.json',{
 '$schema':'https://json-schema.org/draft/2020-12/schema','title':'Journal Entry Draft','type':'object',
 'required':['organization_id','legal_entity_id','period_id','transaction_id','entry_date','currency_code','description','lines','posting_key','rule_snapshot','source_snapshot_hash'],
 'properties':{'organization_id':common_uuid,'legal_entity_id':common_uuid,'period_id':common_uuid,'transaction_id':common_uuid,'entry_date':{'type':'string','format':'date'},'currency_code':{'type':'string','minLength':3,'maxLength':3},'description':{'type':'string','minLength':1},'posting_key':{'type':'string'},'rule_snapshot':{'type':'object'},'source_snapshot_hash':{'type':'string','minLength':64,'maxLength':64},'lines':{'type':'array','minItems':2,'items':{'type':'object','required':['line_no','account_id','debit','credit','currency_code'],'properties':{'line_no':{'type':'integer','minimum':1},'account_id':common_uuid,'debit':{'type':'string','pattern':'^[0-9]+(\\.[0-9]{1,6})?$'},'credit':{'type':'string','pattern':'^[0-9]+(\\.[0-9]{1,6})?$'},'currency_code':{'type':'string','minLength':3,'maxLength':3},'transaction_currency_code':{'type':['string','null']},'transaction_debit':{'type':['string','null']},'transaction_credit':{'type':['string','null']},'exchange_rate':{'type':['string','null']}}}}},'additionalProperties':False
})
dump('economic-event.schema.json',{
 '$schema':'https://json-schema.org/draft/2020-12/schema','title':'Economic Event','type':'object',
 'required':['organization_id','legal_entity_id','event_type','occurred_at','source_refs','idempotency_key','payload'],
 'properties':{'organization_id':common_uuid,'legal_entity_id':common_uuid,'event_type':{'type':'string'},'occurred_at':{'type':'string','format':'date-time'},'source_refs':{'type':'array','minItems':1,'items':{'type':'object','required':['source_type','source_id'],'properties':{'source_type':{'type':'string'},'source_id':common_uuid,'version':{'type':'string'}}}},'idempotency_key':{'type':'string','minLength':8},'payload':{'type':'object'},'trace_id':common_uuid},'additionalProperties':False
})
dump('approval-policy.schema.json',{
 '$schema':'https://json-schema.org/draft/2020-12/schema','title':'Approval Policy','type':'object',
 'required':['policy_key','version_number','scope','approval_steps','sod_constraints','effective_from','status'],
 'properties':{'policy_key':{'type':'string'},'version_number':{'type':'integer','minimum':1},'scope':{'type':'object'},'approval_steps':{'type':'array','minItems':1,'items':{'type':'object','required':['step_key','required_role','required_approvals'],'properties':{'step_key':{'type':'string'},'required_role':{'type':'string'},'required_approvals':{'type':'integer','minimum':1},'max_amount':{'type':'string'}}}},'sod_constraints':{'type':'object','properties':{'no_self_approval':{'type':'boolean'},'separate_poster':{'type':'boolean'},'distinct_approvers':{'type':'boolean'}}},'effective_from':{'type':'string','format':'date'},'effective_to':{'type':['string','null'],'format':'date'},'status':{'enum':['draft','active','retired']}},'additionalProperties':False
})
print('contracts finalized')
