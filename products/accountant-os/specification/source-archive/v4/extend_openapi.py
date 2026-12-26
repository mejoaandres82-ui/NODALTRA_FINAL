import yaml,os
B=os.path.dirname(__file__); p=os.path.join(B,'contracts/openapi.yaml')
spec=yaml.safe_load(open(p,encoding='utf-8'))
# Correct malformed response objects in the starter contract.
resp=spec['paths']['/decision-cases/{decisionCaseId}']['get']['responses']['200']
resp.pop('rule sources and impact',None)
resp['content']={'application/json':{'schema':{'$ref':'#/components/schemas/DecisionCaseDetail'}}}
resp2=spec['paths']['/journals/{journalId}/post']['post']['responses']['409']
resp2['description']='Journal already posted, period locked or state conflict'
# Shared schema for commands whose details are module-specific and additionally constrained by module contract.
schemas=spec['components']['schemas']
schemas['GenericCommand']={
 'type':'object','required':['legalEntityId','payload'],
 'properties':{
  'legalEntityId':{'type':'string','format':'uuid'},
  'effectiveDate':{'type':'string','format':'date'},
  'sourceRefs':{'type':'array','items':{'type':'object','required':['type','id'],'properties':{'type':{'type':'string'},'id':{'type':'string','format':'uuid'},'version':{'type':'string'}}}},
  'expectedVersion':{'type':'string'},
  'payload':{'type':'object','additionalProperties':True}
 },'additionalProperties':False
}
schemas['ResourceEnvelope']={
 'type':'object','required':['requestId','traceId','status','resourceRef'],
 'properties':{
  'requestId':{'type':'string','format':'uuid'},'traceId':{'type':'string','format':'uuid'},
  'status':{'type':'string','enum':['accepted','completed','awaiting_information','review','blocked','failed','pending_confirmation']},
  'resourceRef':{'type':'object','required':['type','id'],'properties':{'type':{'type':'string'},'id':{'type':'string','format':'uuid'}}},
  'requiredActions':{'type':'array','items':{'type':'object'}},
  'evidenceRefs':{'type':'array','items':{'type':'string'}},
  'ruleVersions':{'type':'array','items':{'type':'string'}},
  'errors':{'type':'array','items':{'type':'object'}}
 },'additionalProperties':False
}
schemas['DecisionCaseDetail']={
 'type':'object','required':['decisionCaseId','status','question','snapshotHash','facts','evidenceRefs','ruleRefs','impact','alternatives','authorityRequirements'],
 'properties':{
  'decisionCaseId':{'type':'string','format':'uuid'},'status':{'type':'string'},'question':{'type':'string'},
  'snapshotHash':{'type':'string','minLength':64,'maxLength':64},'facts':{'type':'array','items':{'type':'object'}},
  'missingFacts':{'type':'array','items':{'type':'object'}},'evidenceRefs':{'type':'array','items':{'type':'object'}},
  'ruleRefs':{'type':'array','items':{'type':'object'}},'checkpointResults':{'type':'array','items':{'type':'object'}},
  'impact':{'type':'object'},'alternatives':{'type':'array','items':{'type':'object'}},
  'aiSuggestion':{'type':['object','null']},'authorityRequirements':{'type':'array','items':{'type':'object'}},
  'approvalChain':{'type':'array','items':{'type':'object'}}
 },'additionalProperties':False
}
# Helpers
uuid_param=lambda name:{'in':'path','name':name,'required':True,'schema':{'type':'string','format':'uuid'}}
def post(path,opid,summary,body='GenericCommand',success='202',desc='Accepted; result follows the controlled workflow'):
    spec['paths'][path]={'post':{
      'operationId':opid,'summary':summary,
      'parameters':[{'$ref':'#/components/parameters/IdempotencyKey'}],
      'requestBody':{'required':True,'content':{'application/json':{'schema':{'$ref':f'#/components/schemas/{body}'}}}},
      'responses':{success:{'description':desc,'content':{'application/json':{'schema':{'$ref':'#/components/schemas/ResourceEnvelope'}}}},
                   '403':{'description':'Forbidden by role, authority or segregation policy'},
                   '409':{'description':'State, version or idempotency conflict'},
                   '422':{'description':'Validation, evidence or checkpoint failure'}}}}
# Resource routes
routes=[
('/entities','createLegalEntity','Create legal entity and activate approved configuration'),
('/counterparties','upsertCounterparty','Create or update customer/supplier master data'),
('/procurement/requests','createPurchaseRequest','Create purchase request and run budget checkpoint'),
('/procurement/orders','createPurchaseOrder','Create authorized purchase order'),
('/procurement/orders/{orderId}/confirm-receipt','confirmGoodsReceipt','Confirm goods/service receipt with evidence'),
('/sales/documents','createSalesDocument','Create sales document and revenue workflow'),
('/sales/documents/{documentId}/issue','issueSalesDocument','Prepare and issue sales CFDI through authorized integration'),
('/sales/documents/{documentId}/credit-notes','createCreditNote','Create credit note linked to the source document'),
('/expenses/submissions','submitExpense','Submit expense, receipt and business purpose'),
('/payables/{payableId}/schedule','schedulePayable','Prepare payment schedule after payable validation'),
('/receivables/{receivableId}/apply-payment','applyCustomerPayment','Apply collection to receivable balance'),
('/treasury/payment-orders','createPaymentOrder','Create payment order without releasing funds'),
('/treasury/payment-orders/{paymentOrderId}/submit','submitAuthorizedPayment','Submit only after policy and approvals; external status may remain unknown'),
('/treasury/bank-statements/import','importBankStatement','Import bank statement for reconciliation'),
('/treasury/reconciliations/{reconciliationId}/resolve-match','resolveBankMatch','Resolve a bank match with reason and evidence'),
('/tax/calculation-runs/{runId}/reconcile','reconcileTaxCalculation','Reconcile tax calculation to books and source evidence'),
('/tax/returns/{returnId}/submit','submitAuthorizedTaxReturn','Submit authorized tax return through supported authority channel'),
('/payroll/runs/{runId}/validate','validatePayrollRun','Run payroll, statutory and accounting validations'),
('/payroll/runs/{runId}/approve','approvePayrollRun','Approve payroll run under segregation policy'),
('/inventory/movements','createInventoryMovement','Record inventory movement with source and location'),
('/inventory/counts','submitInventoryCount','Submit physical count and variance evidence'),
('/assets','registerFixedAsset','Register fixed asset and supporting invoice'),
('/assets/{assetId}/depreciation-runs','runAssetDepreciation','Calculate book/tax depreciation separately'),
('/budgets','createBudget','Create versioned budget with approval chain'),
('/budgets/{budgetId}/check-availability','checkBudgetAvailability','Check budget availability for a prospective commitment'),
('/reports/runs','createReportRun','Generate report from consistent ledger snapshot'),
('/close-runs','startPeriodClose','Start close checklist and dependency evaluation'),
('/audit/findings/{findingId}/corrective-actions','createCorrectiveAction','Open corrective action with independent verification'),
('/practice/clients','createPracticeClient','Onboard a client entity into a multi-client accounting practice'),
('/government/budget-events','recordGovernmentBudgetEvent','Record budget event using the public-sector profile'),
('/governance/rules','createRuleProposal','Create versioned rule proposal with source and test references')]
for path,opid,summary in routes:
    # Path-level variables need parameters.
    post(path,opid,summary)
    for part in path.split('/'):
        if part.startswith('{') and part.endswith('}'):
            pname=part[1:-1]
            spec['paths'][path]['post']['parameters'].append(uuid_param(pname))
# Add common read endpoints with scoped resource envelopes.
def get(path,opid,summary,params=[]):
    spec['paths'][path]={'get':{'operationId':opid,'summary':summary,'parameters':params,
      'responses':{'200':{'description':'Authorized resource/list in organization scope','content':{'application/json':{'schema':{'$ref':'#/components/schemas/ResourceEnvelope'}}}},'404':{'description':'Not found in authorized scope'}}}}
get('/entities/{entityId}','getLegalEntity','Get legal entity configuration',[uuid_param('entityId')])
get('/counterparties/{counterpartyId}','getCounterparty','Get counterparty master profile',[uuid_param('counterpartyId')])
get('/receivables','listReceivables','List receivables in authorized entity scope')
get('/payables','listPayables','List payables in authorized entity scope')
get('/tax/obligations','listTaxObligations','List effective-dated tax obligations')
get('/audit/findings','listAuditFindings','List audit findings and exceptions')
get('/governance/rules/{ruleKey}','getRuleDefinition','Get versioned rule definition and provenance',[{'in':'path','name':'ruleKey','required':True,'schema':{'type':'string'}}])
# Add endpoint route index in OpenAPI extensions.
spec['x-module-endpoint-groups']={
 'M01':['/entities','/entities/{entityId}'],'M02':['/counterparties','/counterparties/{counterpartyId}'],
 'M03':['/participants','/participants/{participantId}/profile'],'M04':['/intake/forms/{formKey}','/intake/submissions'],
 'M05':['/documents/upload-intents','/documents/{documentId}/verify'],'M06':['/data-requests','/intake/requests/{requestId}/remind'],
 'M07':['/transactions','/transactions/{transactionId}/validate'],'M08':['/transactions/{transactionId}/workflow','/approvals/{approvalId}/decision'],
 'M09':['/sales/documents','/sales/documents/{documentId}/issue','/sales/documents/{documentId}/credit-notes'],
 'M10':['/procurement/requests','/procurement/orders','/procurement/orders/{orderId}/confirm-receipt'],
 'M11':['/expenses/submissions'],'M12':['/receivables','/receivables/{receivableId}/apply-payment','/payables','/payables/{payableId}/schedule'],
 'M13':['/treasury/payment-orders','/treasury/payment-orders/{paymentOrderId}/submit','/treasury/bank-statements/import','/treasury/reconciliations'],
 'M14':['/journals','/journals/{journalId}/post'],'M15':['/tax/obligations','/tax/calculation-runs','/tax/calculation-runs/{runId}/reconcile','/tax/returns/{returnId}/submit'],
 'M16':['/payroll/runs','/payroll/runs/{runId}/validate','/payroll/runs/{runId}/approve'],
 'M17':['/inventory/movements','/inventory/counts'],'M18':['/assets','/assets/{assetId}/depreciation-runs'],
 'M19':['/budgets','/budgets/{budgetId}/check-availability'],'M20':['/reports/runs'],
 'M21':['/controls/validation-runs','/audit/findings','/audit/findings/{findingId}/corrective-actions'],
 'M22':['/close-runs','/periods/{periodId}/close-check','/periods/{periodId}/close'],
 'M23':['/practice/clients'],'M24':['/government/budget-events'],
 'M25':['/decision-cases','/decision-cases/{decisionCaseId}','/decision-cases/{decisionCaseId}/decide'],
 'M26':['/governance/rules','/governance/rules/{ruleKey}','/governance/rules/{ruleKey}/submit-for-review']}
with open(p,'w',encoding='utf-8') as f: yaml.safe_dump(spec,f,sort_keys=False,allow_unicode=True,width=110)
print('OpenAPI paths:',len(spec['paths']))
