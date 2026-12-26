import csv,os
B=os.path.dirname(__file__)
p=os.path.join(B,'schemas/data_dictionary.csv')
with open(p,encoding='utf-8-sig',newline='') as f: rows=list(csv.DictReader(f)); fields=list(rows[0].keys())
by={(r['schema'],r['table'],r['column_or_constraint']) for r in rows}
def add(schema,table,purpose,col,typ,null,desc,rel=''):
    key=(schema,table,col)
    if key not in by:
        rows.append({'schema':schema,'table':table,'purpose':purpose,'column_or_constraint':col,'sql_type':typ,'nullability':null,'description':desc,'relation_or_constraint':rel})
        by.add(key)
# Decision snapshot has to represent the exact facts, rule and config version seen by a human.
add('decision','decision_cases','Decision snapshot integrity','snapshot_hash','char(64)','NOT NULL','Hash of transaction, evidence versions, profile, rules, configuration, period and impact snapshot.')
# Workflow policy and decision gate are explicit and enforced at posting boundary.
add('workflow','workflow_cases','Approval and professional decision gate','approval_policy_id','uuid','NULL','Approved versioned approval policy used by this workflow.','FK workflow.approval_policies')
add('workflow','workflow_cases','Approval and professional decision gate','initiator_user_id','uuid','NULL','User who initiated the request, used for segregation of duties.','FK identity.users')
add('workflow','workflow_cases','Approval and professional decision gate','preparer_user_id','uuid','NULL','User or service responsible for preparing the transaction, used for segregation of duties.','FK identity.users')
add('workflow','workflow_cases','Approval and professional decision gate','decision_required','boolean','NOT NULL','Whether a Decision Workbench decision is mandatory before posting.','DEFAULT false')
add('workflow','workflow_cases','Approval and professional decision gate','decision_case_id','uuid','NULL','Required professional decision package, when decision_required is true.','FK decision.decision_cases')
# Foreign currency representation: debit/credit are always entity functional-currency values.
for col,typ,null,desc,rel in [
('transaction_currency_code','char(3)','NULL','Original transaction currency, if different or retained for source evidence.',''),
('transaction_debit','numeric(20,6)','NULL','Debit amount in original transaction currency.','CHECK >= 0'),
('transaction_credit','numeric(20,6)','NULL','Credit amount in original transaction currency.','CHECK >= 0'),
('exchange_rate','numeric(20,10)','NULL','Approved conversion rate from transaction currency to entity functional currency.','CHECK > 0'),
('exchange_rate_source','text','NULL','Source or approved policy for exchange rate.',''),
('exchange_rate_date','date','NULL','Effective date of applied exchange rate.','')]:
    add('accounting','journal_lines','Foreign currency audit trail',col,typ,null,desc,rel)
# Clarify monetary semantics.
for r in rows:
    if (r['schema'],r['table'],r['column_or_constraint'])==('accounting','journal_lines','debit'):
        r['description']='Debit in the legal entity functional/base currency; used for the balanced ledger.'
    if (r['schema'],r['table'],r['column_or_constraint'])==('accounting','journal_lines','credit'):
        r['description']='Credit in the legal entity functional/base currency; used for the balanced ledger.'
    if (r['schema'],r['table'],r['column_or_constraint'])==('accounting','journal_lines','currency_code'):
        r['description']='Legal entity functional/base currency for debit and credit amounts.'
# Table-level complete foreign currency tuple constraint.
add('accounting','journal_lines','Foreign currency audit trail','CHECK ((transaction_currency_code IS NULL AND transaction_debit IS NULL AND transaction_credit IS NULL AND exchange_rate IS NULL) OR (transaction_currency_code IS NOT NULL AND transaction_debit IS NOT NULL AND transaction_credit IS NOT NULL AND exchange_rate IS NOT NULL AND exchange_rate > 0))','constraint','','Original-currency amount and exchange rate must be either all present or all absent.','CHECK ((transaction_currency_code IS NULL AND transaction_debit IS NULL AND transaction_credit IS NULL AND exchange_rate IS NULL) OR (transaction_currency_code IS NOT NULL AND transaction_debit IS NOT NULL AND transaction_credit IS NOT NULL AND exchange_rate IS NOT NULL AND exchange_rate > 0))')
# Ensure all rows unique.
keys=[(r['schema'],r['table'],r['column_or_constraint']) for r in rows]
if len(keys)!=len(set(keys)): raise SystemExit('Duplicate data dictionary key created')
with open(p,'w',encoding='utf-8-sig',newline='') as f:
    w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(rows)
print('data dictionary',len(rows),'rows',len(set((r['schema'],r['table']) for r in rows)),'tables')
