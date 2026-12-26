from pathlib import Path
import csv,collections
R=Path('/mnt/data/NODALTRA_Accounting_OS_Blueprint_v2')
def rd(p): return list(csv.DictReader(open(p,encoding='utf-8-sig')))
def wr(p,rows):
 with open(p,'w',encoding='utf-8-sig',newline='') as f:
  w=csv.DictWriter(f,fieldnames=list(rows[0].keys()));w.writeheader();w.writerows(rows)
# remove duplicate field key keeping first
p=R/'schemas/data_dictionary.csv'; rows=rd(p); seen=set(); out=[]
for r in rows:
 k=(r['schema'],r['table'],r['column_or_constraint'])
 if k not in seen:seen.add(k);out.append(r)
wr(p,out)
# task/control IDs reconciliation
T=rd(R/'task_catalog.csv'); C=rd(R/'control_matrix.csv')
# merge duplicate INPUT-01 by preserving strongest detailed version
seen={}
for r in C:
 if r['control_id'] not in seen: seen[r['control_id']]=r
 elif r['control_id']=='INPUT-01':
  old=seen[r['control_id']]
  old['risk_or_error']='Formulario omite un campo requerido o no contextualiza la captura'
  old['root_cause']='Esquema dinámico mal configurado o lista de requisitos incompleta'
  old['preventive_control']='Contrato de formulario versionado por operación, perfil fiscal y reglas required_when; revisión de esquema antes de publicar'
  old['detective_control']='Comparar campos enviados contra el catálogo versionado de requisitos y pruebas de casos positivos/negativos'
  old['corrective_action']='Retirar versión defectuosa, reconstruir solicitudes afectadas y solicitar los campos faltantes a su propietario'
  old['control_owner']='Input Product Owner + Data Steward'
# Build map from task refs -> tasks
ref_tasks=collections.defaultdict(list)
for t in T:
 for ref in t['control_ids'].split(';'):
  ref=ref.strip()
  if ref: ref_tasks[ref].append(t)
module_prefix={'AP':'M12','ASSET':'M18','AUD':'M21','BANK':'M13','BUD':'M19','CFG':'M01','CLOSE':'M22','CONS':'M20','COST':'M17','DATA':'M07','DEC':'M25','EXP':'M11','FIRM':'M23','GL':'M14','GOV':'M24','IMP':'M14','INV':'M17','MDM':'M02','PAY':'M16','PERIOD':'M01','REG':'M26','REP':'M20','REV':'M09','RULE':'M26','SOD':'M08','TAX':'M15','TRE':'M13','WF':'M08','INPUT':'M04'}
known=set(seen)
for cid,ts in ref_tasks.items():
 if cid in known: continue
 prefix=cid.split('-')[0]
 tasknames='; '.join(t['task'] for t in ts)
 role=' / '.join(dict.fromkeys(t['responsible_role'] for t in ts))
 if prefix in ('SOD','WF','CFG','PERIOD','RULE','REG'): severity='CRITICAL'
 elif prefix in ('TAX','PAY','GL','AP','BANK','CLOSE','GOV','ASSET'): severity='HIGH'
 else: severity='MEDIUM'
 # Tailored title based on task usages
 seen[cid]={
  'control_id':cid,
  'risk_or_error':f'Fallo de control en {tasknames}',
  'root_cause':'Dato de entrada incompleto, regla ausente, configuración incorrecta o transición de proceso no validada.',
  'preventive_control':f'Aplicar regla de dominio {cid}, validar precondiciones, perfil y vigencia antes de ejecutar: {tasknames}.',
  'detective_control':'Ejecutar checkpoint determinista y prueba automatizada; registrar evidencia de entrada, resultado y regla utilizada.',
  'corrective_action':'Bloquear transición afectada, abrir excepción con causa raíz, asignar responsable, corregir mediante flujo autorizado y reejecutar el control.',
  'control_owner':role or 'Dueño del proceso',
  'severity':severity,
  'automated_test_id':f'AT-{cid}-001',
  'module_id':module_prefix.get(prefix,'M07'),
  'control_type':'PREVENTIVE_DETECTIVE_CORRECTIVE',
  'evidence_required':'Persistir evidencia, origen, actor, timestamp, trace_id, versión de regla y resultado de prueba.'
 }
wr(R/'control_matrix.csv',list(seen.values()))
# ensure mapping columns for every task and stable control references
T=rd(R/'task_catalog.csv'); control_ids=set(seen)
missing=[]
for t in T:
 for ref in t['control_ids'].split(';'):
  if ref.strip() and ref.strip() not in control_ids:missing.append((t['task_id'],ref))
print('duplicates removed; controls',len(seen),'task missing refs',len(missing),'dictionary rows',len(out))
