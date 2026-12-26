import os,yaml
B=os.path.dirname(__file__)
p=os.path.join(B,'contracts/module-contracts.yaml')
o=yaml.safe_load(open(p,encoding='utf-8'))
mapx={
'M01':(['tenancy','config','accounting'],'entity.configuration.versioned'),
'M02':(['master','accounting'],'master_data.updated'),
'M03':(['identity'],'participant.invited;participant.profile.versioned'),
'M04':(['intake'],'intake.request.created;intake.submission.received;intake.requirement.missing;intake.requirement.fulfilled'),
'M05':(['documents'],'document.received;document.verified;document.rejected'),
'M06':(['intake','workflow'],'intake.requirement.missing;intake.requirement.fulfilled'),
'M07':(['operations'],'economic_event.created;transaction.created;transaction.validated'),
'M08':(['workflow'],'workflow.task.assigned;workflow.approved'),
'M09':(['sales','receivables'],'sales.document.issued;receivable.created;receivable.payment.applied'),
'M10':(['procurement','payables'],'purchase.request.created;purchase.order.approved;goods.receipt.confirmed;payable.created'),
'M11':(['expenses'],'expense.submitted;expense.approved;expense.reimbursed'),
'M12':(['receivables','payables'],'receivable.created;payable.created;receivable.payment.applied;payable.payment.applied'),
'M13':(['treasury'],'payment.order.approved;payment.submitted;payment.confirmed;bank.transaction.imported;bank.transaction.matched'),
'M14':(['accounting'],'journal.draft.created;journal.posted;journal.reversed'),
'M15':(['tax'],'tax.calculation.completed;tax.return.acknowledged'),
'M16':(['payroll'],'payroll.run.approved'),
'M17':(['inventory'],'inventory.movement.posted'),
'M18':(['assets'],'asset.depreciation.posted'),
'M19':(['budget','government'],'budget.commitment.created'),
'M20':(['reporting'],'report.run.completed'),
'M21':(['controls','audit'],'checkpoint.evaluated;exception.opened;exception.resolved'),
'M22':(['close'],'period.close.blocked;period.closed'),
'M23':(['practice'],'practice.client.onboarded;practice.engagement.created'),
'M24':(['government','budget'],'government.budget.event.recorded;government.report.generated'),
'M25':(['decision'],'decision.required;decision.stale;decision.approved;decision.rejected'),
'M26':(['governance'],'regulatory.source.updated;rule.version.approved;rule.version.activated')}
for c in o['contracts']:
 d,e=mapx[c['module_key']]
 c['data_domains']=d
 c['published_events']=e.split(';')
 c['consumed_events']=[]
# consumer subscriptions by upstream event
subs={
'M04':['participant.profile.versioned'],'M05':['intake.submission.received'],'M06':['intake.requirement.missing'],'M07':['document.verified','intake.requirement.fulfilled'],
'M08':['transaction.validated','decision.approved'],'M09':['transaction.validated'],'M10':['transaction.validated'],'M11':['transaction.created'],
'M12':['sales.document.issued','purchase.order.approved','payment.confirmed'],'M13':['payable.created','receivable.created'],
'M14':['transaction.validated','workflow.approved'],'M15':['journal.posted','tax.calculation.completed'],
'M16':['participant.profile.versioned'],'M17':['goods.receipt.confirmed','sales.document.issued'],
'M18':['journal.posted'],'M19':['payable.created','budget.commitment.created'],'M20':['journal.posted','period.closed'],
'M21':['transaction.created','journal.posted','payment.submitted','rule.version.activated'],
'M22':['journal.posted','tax.return.acknowledged','payroll.run.approved','bank.transaction.matched'],
'M23':['participant.invited'],'M24':['budget.commitment.created'],'M25':['checkpoint.evaluated','exception.opened'],'M26':['regulatory.source.updated']}
for c in o['contracts']: c['consumed_events']=subs.get(c['module_key'],[])
with open(p,'w',encoding='utf-8') as f: yaml.safe_dump(o,f,sort_keys=False,allow_unicode=True,width=110)
print('module contracts enriched')
