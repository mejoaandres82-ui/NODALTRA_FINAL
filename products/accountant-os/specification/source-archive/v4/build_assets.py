from pathlib import Path
import csv, zipfile, shutil
B=Path('/mnt/data'); O=B/'NODALTRA_Accounting_OS_Blueprint_v2'
# Pipe-delimited catalog is compact to maintain; each task maps input -> automation -> output -> control -> owner -> test.
TASKS='''
Configuración|Alta de organización|Contrato y datos jurídicos|Crear tenant; deduplicar; validar estado|Organización habilitada|CTX-01|Admin plataforma|AT-ORG-001
Configuración|Alta de entidad legal|RFC, razón social, régimen, constancia|Validar datos y versionar perfil fiscal|Entidad legal verificada|TAX-01;CTX-01|Admin fiscal|AT-ORG-002
Configuración|Configurar sucursales y centros|Estructura organizacional|Crear centros, responsables y dimensiones|Árbol organizacional versionado|MDM-02|Admin cliente|AT-ORG-003
Configuración|Configurar catálogo de cuentas|Catálogo autorizado|Importar, mapear, comprobar jerarquía y vigencia|Catálogo versionado|GL-01|Contador responsable|AT-GL-001
Configuración|Configurar políticas contables|Políticas aprobadas|Versionar criterios de reconocimiento y valuación|Política activa y aprobada|RULE-01;SOD-01|Contralor|AT-RULE-001
Configuración|Configurar periodos|Calendario del ejercicio|Crear periodos y estados de apertura/cierre|Calendario contable|PERIOD-01|Contador responsable|AT-CLOSE-001
Configuración|Configurar moneda y FX|Moneda funcional y fuente cambiaria|Validar moneda, precisión y fuente/timestamp FX|Política monetaria|GL-02|Contralor|AT-GL-002
Configuración|Configurar matriz de aprobación|Facultades y límites|Generar matriz por importe, riesgo, entidad y tipo|Workflow policy versionada|SOD-01|Admin autorizado|AT-WF-001
Configuración|Actualizar parámetro crítico|Solicitud y cambio normativo|Crear nueva versión, diff, pruebas y aprobación|Configuración vigente con historial|CFG-01;SOD-01|Admin + aprobador|AT-CFG-001
Participantes|Invitar contribuyente|Identidad, correo/teléfono y autorización|Crear invitación con enlace seguro, expiración y scope|Membership/invitación|ID-01;PRIV-01|Despacho|AT-INPUT-001
Participantes|Alta de proveedor|Constancia, contacto y cuenta bancaria|Extraer datos, deduplicar, verificar y pedir faltantes|Perfil proveedor verificado|MDM-01;VEND-01|Compras/proveedor|AT-INPUT-002
Participantes|Alta de trabajador|Expediente y alta autorizada|Captura guiada y perfil laboral versionado|Expediente laboral|PAY-01;PRIV-02|RH|AT-PAY-001
Participantes|Actualizar perfil fiscal|Constancia nueva o cambio|Versionar; comparar; validar vigencia y fuente|Nueva versión confirmada|TAX-01;DATA-01|Contribuyente/fiscal|AT-INPUT-003
Captura|Recibir ticket por foto|Imagen móvil|Escaneo, OCR, clasificación y revisión de campos|Documento y extracción trazable|DOC-01;DOC-02|Empleado|AT-DOC-001
Captura|Recibir CFDI XML|XML original|Parseo estructurado, UUID, emisor/receptor y estado|CFDI estructurado|TAX-03;DOC-02|Participante/conector SAT|AT-DOC-002
Captura|Recibir PDF/contrato/estado|Archivo aportado|Clasificación, extracción y relación de evidencia|Documento indexado|DOC-01;DOC-03|Participante|AT-DOC-003
Captura|Detectar duplicado|Hash, UUID y referencia|Dedupe por múltiples claves; no generar segundo efecto|Documento vinculado al existente|DOC-04;IDEM-01|Sistema|AT-DOC-004
Captura|Detectar dato faltante|Schema y contexto de operación|Evaluar reglas required_when|Missing requirement con dueño|INPUT-01|Sistema|AT-INPUT-004
Captura|Solicitar faltante|Requirement y data owner|Crear solicitud segura, fecha límite y canal|Data request|REQ-01;PRIV-03|Sistema|AT-INPUT-005
Captura|Recordatorio/escalamiento|Solicitud vencida|Aplicar frecuencia, dedupe y escalamiento|Notificación auditada|REQ-02|Sistema|AT-INPUT-006
Captura|Recibir corrección|Solicitud abierta|Versionar respuesta y volver a validar|Submission corregida|DATA-02;AUD-01|Participante|AT-INPUT-007
Captura|Capturar finalidad del gasto|Operación y política|Preguntar motivo, proyecto y centro cuando aplique|Contexto estructurado|INPUT-02|Empleado|AT-EXP-001
Captura|Registrar recepción de almacén|PO, bienes y foto/QR|Captura de cantidad, unidad, lote, caducidad y aceptación|Goods receipt|PROC-04;INV-01|Almacenista|AT-PROC-001
Captura|Importar CSV/XLSX|Archivo y plantilla|Validar columnas, tipos, totales y errores por fila|Import batch con reporte|IMP-01|Contador|AT-IMP-001
Ventas|Registrar pedido/contrato|Pedido o contrato|Crear sales order y vincular cliente|Pedido registrado|REV-01|Ventas|AT-REV-001
Ventas|Confirmar entrega/servicio|Acuse o evidencia|Registrar entrega/aceptación|Delivery record|REV-02|Operaciones|AT-REV-002
Ventas|Determinar reconocimiento|Contrato, entrega y política|Aplicar regla contable temporal; escalar juicio|Propuesta de reconocimiento|REV-03;RULE-01|Contabilidad|AT-REV-003
Ventas|Emitir/vincular CFDI|Datos cliente y operación|Preparar datos; integrar PAC soportado o relacionar UUID|CFDI vinculado|TAX-03|Facturación autorizada|AT-REV-004
Ventas|Registrar cuenta por cobrar|Venta reconocida/CFDI|Crear submayor AR y vencimientos|AR item|AR-01|Sistema|AT-AR-001
Ventas|Aplicar cobro|Movimiento bancario y saldo|Proponer match; aprobar cuando ambiguo|Receipt application|AR-02;BANK-03|Tesorería|AT-AR-002
Ventas|Aplicar pago parcial|Cobro parcial|Aplicar importe y conservar saldo abierto|Saldo actualizado|AR-02|Sistema|AT-AR-003
Ventas|Registrar nota de crédito|Autorización y CFDI relacionado|Vincular origen y preparar ajuste|Credit note y asiento propuesto|REV-04;TAX-04|Ventas/fiscal|AT-REV-005
Ventas|Gestionar cartera vencida|AR y vencimientos|Aging, tareas de cobranza y escalamiento|Aging report|AR-03|Cobranza|AT-AR-004
Ventas|Estimar incobrabilidad|Historial y política|Calcular propuesta y solicitar juicio profesional|Provisión propuesta|AR-04|Contador|AT-AR-005
Ventas|Conciliar ventas/depósitos|POS, CFDI, banco|Relacionar lotes, comisiones y diferencias|Sales reconciliation|REV-05;BANK-03|Contabilidad|AT-REV-006
Compras|Generar requisición|Solicitud departamental|Formulario contextual y centro de costo|Purchase request|PROC-01|Solicitante|AT-PROC-002
Compras|Validar presupuesto|Requisición y presupuesto|Reservar/verificar disponibilidad|Budget check|BUD-01|Presupuesto|AT-BUD-001
Compras|Evaluar proveedor|Perfil y documentación|Validar RFC, duplicados y riesgo|Supplier status|MDM-01;VEND-01|Compras|AT-PROC-003
Compras|Comparar cotizaciones|Cotizaciones|Normalizar precio, moneda, impuestos y condiciones|Comparative analysis|PROC-02|Compras|AT-PROC-004
Compras|Emitir orden|Requisición aprobada|Generar PO versionada|Purchase order|PROC-03|Compras|AT-PROC-005
Compras|Confirmar recepción|PO y evidencia física/servicio|Captura directa de recepción|Goods receipt|PROC-04|Almacén/área|AT-PROC-006
Compras|Validar factura proveedor|XML/PDF y PO|Validar CFDI, emisor/receptor y conceptos|Supplier invoice validation|TAX-03;DOC-02|Sistema|AT-PROC-007
Compras|Three-way match|PO, recepción, factura|Comparar cantidades/precios/impuestos/tolerancias|Match PASS o excepción|PROC-05|Sistema/compras|AT-PROC-008
Compras|Reconocer AP|Factura, recepción y política|Determinar obligación y vencimiento|AP item|AP-01;RULE-01|Contabilidad|AT-AP-001
Compras|Programar pago|AP y liquidez|Priorizar vencimientos y proponer calendario|Payment proposal|TRE-01;SOD-01|Tesorería|AT-AP-002
Compras|Verificar beneficiario|Cambio de cuenta proveedor|Verificación fuera de banda y doble control|Beneficiary verified|VEND-01|Tesorería/segundo verificador|AT-BANK-001
Compras|Liberar pago|Pago aprobado|Enviar instrucción y consultar resultado externo|Payment state confirmado/pendiente|BANK-05;IDEM-01|Liberador autorizado|AT-BANK-002
Compras|Aplicar pago a factura|Confirmación bancaria|Aplicar pagos parciales, comisiones y remanentes|AP application|AP-02|Sistema|AT-AP-003
Compras|Conciliar proveedor|Auxiliar y estado proveedor|Comparar saldos y movimientos|Vendor reconciliation|AP-03|Contabilidad|AT-AP-004
Gastos|Solicitar anticipo|Motivo, viaje/proyecto|Validar límites y presupuesto|Advance request|EXP-01|Empleado|AT-EXP-002
Gastos|Aprobar anticipo|Solicitud y matriz|Workflow con segregación|Approval|SOD-01|Aprobador|AT-EXP-003
Gastos|Capturar gasto|Foto, ticket, CFDI o tarjeta|OCR, perfil y contexto|Expense record|EXP-02;DOC-02|Empleado|AT-EXP-004
Gastos|Evaluar deducibilidad|CFDI, finalidad y reglas|Determinar tratamiento fiscal separado del contable|Tax treatment proposal|TAX-05|Fiscal|AT-EXP-005
Gastos|Comprobar viáticos|Destino, fecha, ticket, CFDI|Cruzar política y documentos|Expense report|EXP-03|Empleado/contador|AT-EXP-006
Gastos|Calcular reembolso|Gastos aprobados y anticipo|Calcular saldo y proponer pago|Reimbursement payable|EXP-04|Sistema/tesorería|AT-EXP-007
Gastos|Liquidar anticipo no utilizado|Saldo y devolución|Relacionar devolución bancaria|Advance settlement|EXP-05|Empleado/tesorería|AT-EXP-008
Gastos|Detectar gasto duplicado|Hash, UUID, importe y fecha|Dedupe y reglas de anomalía|Exception|EXP-06|Sistema/auditor|AT-EXP-009
Tesorería|Importar estado bancario|API o archivo|Parsear, validar periodo, hash y duplicados|Statement batch|BANK-01|Tesorería|AT-BANK-003
Tesorería|Clasificar movimiento|Movimiento y referencias|Proponer naturaleza sin presumir ingreso fiscal|Bank transaction candidate|BANK-02|Sistema|AT-BANK-004
Tesorería|Conciliar cobro|Banco y AR|Matching multivariable con umbral|Reconciliation match|BANK-03|Sistema/tesorería|AT-BANK-005
Tesorería|Conciliar pago|Banco y AP|Matching por beneficiario, referencia, importe y moneda|Reconciliation match|BANK-03|Sistema/tesorería|AT-BANK-006
Tesorería|Identificar traspaso propio|Dos movimientos/cuentas propias|Relacionar pares y evitar doble registro|Internal transfer|BANK-04|Sistema|AT-BANK-007
Tesorería|Registrar comisión/interés|Movimiento bancario|Clasificar y proponer asiento|Bank charge entry|BANK-05|Contabilidad|AT-BANK-008
Tesorería|Investigar movimiento desconocido|Movimiento sin match|Asignar solicitud al dueño de la información|Exception/data request|BANK-06|Tesorería|AT-BANK-009
Tesorería|Proyectar liquidez|AR, AP y estados bancarios|Forecast por vencimiento y escenarios|Cash forecast|TRE-02|Finanzas|AT-TRE-001
Contabilidad|Mapear operación a cuentas|Evento y política|Proponer mapping versionado|Account mapping proposal|GL-01|Sistema/contador|AT-GL-003
Contabilidad|Generar póliza|Operación validada|Reglas deterministas generan líneas|Journal draft|GL-02|Sistema|AT-GL-004
Contabilidad|Validar partida doble|Líneas de póliza|Sumar NUMERIC exacto y bloquear descuadre|Balanced journal|GL-03|Sistema|AT-GL-005
Contabilidad|Validar periodo/cuenta|Póliza y catálogo|Comprobar periodo abierto y cuenta vigente|Posting eligibility|GL-04|Sistema|AT-GL-006
Contabilidad|Contabilizar póliza|Póliza aprobada|Posting transaccional e idempotente|Posted journal|GL-05|Servicio contable|AT-GL-007
Contabilidad|Revertir/corregir póliza|Error confirmado|Crear reversa/ajuste enlazado|Corrective journal|GL-06|Contador/aprobador|AT-GL-008
Contabilidad|Generar libro diario|Pólizas posted|Consulta cronológica reproducible|Journal report|GL-07|Sistema|AT-GL-009
Contabilidad|Generar libro mayor|Líneas posted|Agrupar por cuenta y saldo|General ledger report|GL-07|Sistema|AT-GL-010
Contabilidad|Generar balanza|Mayor y saldos|Calcular saldos y movimientos|Trial balance|GL-08|Sistema|AT-GL-011
Contabilidad|Conciliar auxiliares|Submayor y cuenta de control|Comparar saldos y diferencias|Subledger reconciliation|GL-09|Sistema/contador|AT-GL-012
Contabilidad|Registrar provisiones/devengos|Contratos, consumo y política|Proponer asiento y reversión según regla|Accrual proposal|GL-10|Contador|AT-GL-013
Contabilidad|Calcular depreciación|Registro de activos|Calcular método y vida útil contable|Depreciation proposal|ASSET-02|Sistema/contador|AT-ASSET-001
Contabilidad|Revaluar moneda extranjera|Saldos y fuente FX|Calcular diferencia cambiaria|FX adjustment proposal|GL-11|Contador|AT-GL-014
Contabilidad|Ajustes de cierre|Checklist y evidencia|Preparar, validar y aprobar ajustes|Closing journals|CLOSE-01|Contador|AT-CLOSE-002
Contabilidad|Consolidar entidades|Libros y relaciones intercompañía|Mapear, eliminar y consolidar|Consolidated statements|CONS-01|Consolidador|AT-CONS-001
Contabilidad|Bloquear periodo|Cierre aprobado|Lock transaccional y rechazar posting ordinario|Closed period|CLOSE-02|Contador responsable|AT-CLOSE-003
Fiscal|Actualizar calendario fiscal|Perfil y normativa|Crear obligaciones por entidad/periodo|Tax calendar|TAX-01|Sistema/especialista|AT-TAX-003
Fiscal|Recuperar CFDI|Autorización y servicio SAT|Consulta/recuperación por canal soportado|CFDI sync batch|TAX-02|Contribuyente/conector|AT-TAX-004
Fiscal|Validar CFDI|XML y estatus|Validar estructura, UUID, RFC, estado y relaciones|CFDI registry|TAX-03|Sistema|AT-TAX-005
Fiscal|Monitorear cancelación/sustitución|Estatus CFDI|Detectar impactos y recalcular casos|CFDI lifecycle event|TAX-04|Sistema/fiscal|AT-TAX-006
Fiscal|Determinar IVA|Operación, régimen y regla|Aplicar regla temporal aprobada|IVA determination|TAX-05|Fiscal|AT-TAX-007
Fiscal|Determinar ISR provisional|Bases y reglas vigentes|Cálculo reproducible|Tax calculation run|TAX-06|Motor fiscal|AT-TAX-008
Fiscal|Determinar retenciones|Pagos, CFDI y contratos|Aplicar supuestos/tasas versionadas|Withholding run|TAX-07|Motor fiscal|AT-TAX-009
Fiscal|Preparar informativas|Libros y fuentes fiscales|Generar papel de trabajo y archivo|Information return draft|TAX-08|Sistema/fiscal|AT-TAX-010
Fiscal|Conciliar fiscal-contable|CFDI, pagos, contabilidad|Bridge por concepto y periodo|Tax reconciliation|TAX-09|Sistema/fiscal|AT-TAX-011
Fiscal|Preparar declaración|Cálculo validado|Generar borrador y soporte|Tax return draft|TAX-10|Sistema|AT-TAX-012
Fiscal|Autorizar/presentar|Borrador y facultades|Obtener aprobación y presentar vía canal soportado|Submission attempt|TAX-11|Contribuyente autorizado|AT-TAX-013
Fiscal|Verificar acuse|Respuesta externa|Confirmar folio, fecha y estado|Submission confirmed|TAX-12|Sistema|AT-TAX-014
Fiscal|Preparar/pagar impuesto|Línea captura|Enviar/conciliar pago con confirmación|Tax payment record|TAX-13|Tesorería autorizada|AT-TAX-015
Fiscal|Atender requerimiento|Notificación oficial|Crear expediente, plazos y tareas|Tax case|TAX-14|Fiscal/representante|AT-TAX-016
Fiscal|Actualizar regla normativa|Publicación oficial|Proponer cambio, impacto, pruebas y aprobación|Rule version|RULE-01|Responsable normativo|AT-RULE-002
Nómina|Alta de trabajador|Documentos y alta|Crear expediente versionado|Employee profile|PAY-01|RH|AT-PAY-003
Nómina|Actualizar salario/contrato|Movimiento aprobado|Versionar fecha efectiva|Compensation version|PAY-02|RH|AT-PAY-004
Nómina|Capturar asistencia/incidencia|Reloj/portal/archivo|Importar, validar calendario y duplicados|Attendance records|PAY-03|RH/jefe|AT-PAY-005
Nómina|Calcular percepciones|Salario y conceptos|Motor determinista por vigencia|Earning lines|PAY-04|Motor nómina|AT-PAY-006
Nómina|Calcular deducciones/retenciones|Percepciones y tablas|Calcular con desglose|Deduction lines|PAY-05|Motor nómina|AT-PAY-007
Nómina|Vacaciones y aguinaldo|Historial laboral|Calcular días y base conforme a reglas|Benefit calculation|PAY-06|Motor nómina|AT-PAY-008
Nómina|Finiquito/liquidación|Baja y contrato|Preparar cálculo y escalar a revisión|Settlement draft|PAY-07|Especialista laboral|AT-PAY-009
Nómina|Validar corrida|Todos los trabajadores|Reconciliar detalle, totales y atípicos|Payroll validation|PAY-08|Sistema/RH|AT-PAY-010
Nómina|Generar CFDI nómina|Corrida aprobada|Timbrar vía PAC soportado y validar respuesta|Payroll CFDI|PAY-09|Nómina autorizada|AT-PAY-011
Nómina|Preparar dispersión|Nómina aprobada|Generar archivo/instrucción|Payment batch|PAY-10|Tesorería|AT-PAY-012
Nómina|Conciliar dispersión|Confirmación bancaria|Comparar trabajador, neto y estado|Payroll reconciliation|PAY-11|Sistema/tesorería|AT-PAY-013
Nómina|Preparar SUA/IMSS|Movimientos y tablas vigentes|Exportar/importar por interfaz permitida|Social security run|PAY-12|Especialista IMSS|AT-PAY-014
Nómina|Conciliar cuotas/INFONAVIT|SUA, línea, pago y registros|Cruzar aportaciones y confirmaciones|Contribution reconciliation|PAY-13|Nómina/tesorería|AT-PAY-015
Nómina|Cerrar nómina|CFDI, pagos, cuotas y póliza|Checklist bloqueante|Payroll close|PAY-14|Responsable nómina|AT-PAY-016
Inventario y costos|Movimiento de inventario|Recepción, venta o consumo|Crear stock movement con origen|Stock ledger entry|INV-01|Almacén/POS|AT-INV-001
Inventario y costos|Conteo físico|Conteo/lector móvil|Comparar teoría y físico|Count variance|INV-02|Almacén|AT-INV-002
Inventario y costos|Merma/devolución|Evidencia y autorización|Clasificar causa y ajuste|Inventory adjustment|INV-03|Almacén/aprobador|AT-INV-003
Inventario y costos|Valuar inventario|Movimientos y método|Ejecutar método autorizado|Valuation run|INV-04|Motor costos|AT-INV-004
Inventario y costos|Calcular costo producción/ventas|Consumo, BOM y mano de obra|Asignar costos directos/indirectos|Costing result|COST-01|Contador costos|AT-COST-001
Activos|Alta activo fijo|Factura, recepción y clasificación|Crear ficha, costo y ubicación|Fixed asset|ASSET-01|Activos|AT-ASSET-002
Activos|Depreciación fiscal separada|Base y reglas fiscales|Calcular por libro fiscal separado|Tax depreciation schedule|ASSET-03|Fiscal|AT-ASSET-003
Activos|Transferir ubicación/responsable|Solicitud y aceptación|Workflow y movement|Asset transfer|ASSET-04|Responsable activo|AT-ASSET-004
Activos|Deterioro/baja/venta|Evidencia y estimación|Preparar análisis; revisión profesional|Impairment/disposal case|ASSET-05|Contador/valuador|AT-ASSET-005
Presupuesto|Crear presupuesto anual|Plan aprobado|Versionar líneas/dimensiones|Budget baseline|BUD-01|Finanzas|AT-BUD-002
Presupuesto|Reservar/comprometer recurso|Solicitud/contrato|Controlar disponibilidad|Commitment|BUD-02|Presupuesto|AT-BUD-003
Presupuesto|Comparar presupuesto vs ejecución|Ledger y presupuesto|Calcular variaciones|Budget report|BUD-03|Finanzas|AT-BUD-004
Reporting|Preparar estados financieros|Mayor y auxiliares|Generar estados según marco/mapeo|Financial statements|REP-01|Contador|AT-REP-001
Reporting|Preparar flujo de efectivo|Movimientos clasificados|Agrupar operación/inversión/financiamiento|Cash flow|REP-02|Contador|AT-REP-002
Reporting|Analizar indicadores|Saldos históricos|Calcular ratios reproducibles|KPI package|REP-03|Finanzas|AT-REP-003
Auditoría|Ejecutar pruebas de auditoría|Plan y población|Pruebas automáticas y muestras trazables|Audit finding/evidence|AUD-01|Auditor|AT-AUD-001
Auditoría|Investigar hallazgo|Excepción y evidencia|Causa raíz, acción y verificación independiente|Corrective action|AUD-02|Dueño proceso/auditor|AT-AUD-002
Cierre|Ejecutar checklist|Estados reales de módulos|Evaluar requisitos dinámicamente|Close run|CLOSE-01|Sistema/contador|AT-CLOSE-004
Cierre|Aprobar y bloquear periodo|Conciliaciones y hallazgos|Validar bloqueos y aplicar lock|Period close|CLOSE-02|Contador responsable|AT-CLOSE-005
Cierre|Cierre anual|Cierres mensuales|Ejecutar cierre y transferir saldos|Annual close package|CLOSE-03|Contador|AT-CLOSE-006
Cierre|Archivar expediente|Política de conservación|Aplicar retención y legal hold|Archived evidence pack|DOC-05|Records owner|AT-DOC-005
Despachos|Administrar cartera multi-RFC|Clientes y contratos|Dashboard por entidad y calendario|Practice portfolio|FIRM-01|Socio despacho|AT-FIRM-001
Despachos|Asignar responsable y revisor|Capacidad y conflicto|Workflow de asignación/revisión|Task assignment|FIRM-02;SOD-01|Gerente despacho|AT-FIRM-002
Despachos|Controlar honorarios/entregables|Contrato y calendario|Facturar servicios y controlar entregables|Engagement status|FIRM-03|Administración|AT-FIRM-003
Gobierno|Configurar perfil público|Normativa y catálogos|Activar momentos y clasificadores específicos|Government profile|GOV-01|Contador gubernamental|AT-GOV-001
Gobierno|Registrar momentos contables|Presupuesto y operación|Registrar momentos aplicables en secuencia|Budget ledger events|GOV-02|Contabilidad pública|AT-GOV-002
Gobierno|Preparar Cuenta Pública/informes|Registros y catálogos|Generar reportes según regla vigente|Government report pack|GOV-03|Contabilidad pública|AT-GOV-003
Gobierno|Integrar expediente de fiscalización|Compra, contrato, recepción y pago|Armar expediente comprobatorio|Audit evidence pack|GOV-04|Control público|AT-GOV-004
Gobierno|Atender observación|Pliego/observación|Asignar responsable, plazo y respuesta|Observation case|GOV-05|Ente público|AT-GOV-005
'''
rows=[line.split('|') for line in TASKS.strip().splitlines()]
with (O/'task_catalog.csv').open('w',newline='',encoding='utf-8-sig') as f:
    w=csv.writer(f); w.writerow(['task_id','domain','task','trigger_input','automation','output','control_ids','responsible_role','acceptance_test_id'])
    for i,row in enumerate(rows,1): w.writerow([f'TSK-{i:03d}',*row])

# Control catalog: risk|cause|prevent|detect|correct|owner|severity|test
CONTROLS='''
CTX-01|Operación en entidad/tenant equivocado|Contexto omitido o acceso amplio|Derivar organización de sesión; validar entidad; RLS y FK compuestas|Pruebas de aislamiento, logs de acceso|Bloquear, investigar exposición y activar respuesta|Seguridad + Data Owner|CRITICAL|AT-SEC-001
ID-01|Suplantación o perfil no autorizado|Enlace reenviado o sesión comprometida|MFA, enlace temporal de un uso, mínimo privilegio|Alertas de acceso anómalo|Revocar token, congelar solicitud y reautenticar|IAM Owner|CRITICAL|AT-SEC-002
PRIV-01|Tratamiento de datos sin finalidad/base aplicable|Captura excesiva o aviso incorrecto|Purpose registry, aviso versionado, consentimiento/base aplicable|Auditoría de campos y consentimientos|Bloquear tratamiento secundario; gestionar derechos|Privacy Officer|CRITICAL|AT-PRIV-001
PRIV-02|Exposición de datos laborales/financieros|Permisos amplios|RBAC/ABAC, campos sensibles y cifrado|Pruebas de autorización|Revocar accesos, contener e investigar|Security + HR Data Owner|CRITICAL|AT-PRIV-002
PRIV-03|Datos sensibles en notificaciones|Adjuntos o importes completos en mensajes|Enviar solo aviso y enlace seguro breve|Escaneo de plantillas/canales|Retirar enlace y rotar token|Messaging Owner|HIGH|AT-PRIV-003
DOC-01|Archivo malicioso/corrupto|Upload sin inspección|MIME real, antivirus, cuarentena, límites|Escaneo de malware y cuarentena|Aislar y pedir reemplazo|Document Platform|CRITICAL|AT-DOC-001
DOC-02|OCR/extracción incorrecta|Imagen borrosa o modelo falla|Preferir XML; validación de esquema; confirmación de campos críticos|Comparación fuente/valor y muestreo|Recaptura/corrección y nueva versión de extracción|Document Ops|HIGH|AT-DOC-002
DOC-03|Documento vinculado a operación equivocada|Matching por importe aislado|Cruce entidad, fecha, moneda, parte, concepto y referencia|Baja confianza y muestreo|Desvincular con evento auditado y volver a asociar|Accounting Ops|HIGH|AT-DOC-003
DOC-04|Documento/CFDI procesado dos veces|Reenvío/reintento|Hash, UUID, clave externa e idempotencia|Monitor de duplicados|Suprimir segundo efecto y revisar postings|Document Ops|CRITICAL|AT-DOC-004
DOC-05|Pérdida de evidencia|Borrado o retención no definida|Versionado, backup, retención y legal hold|Restore drills e inventario documental|Restaurar y activar incidente|Records Owner|CRITICAL|AT-DOC-005
INPUT-01|Operación incompleta|Formulario genérico/campos omitidos|Schema contextual y required_when|Completeness gate antes del workflow|Solicitar al data owner, no al contador|Intake Owner|HIGH|AT-INPUT-001
REQ-01|Solicitud no llega al responsable|Owner mal asignado|Matriz de responsabilidad con fallback|SLA y delivery receipts|Reasignar y escalar|Workflow Owner|MEDIUM|AT-REQ-001
REQ-02|Recordatorios duplicados o excesivos|Retries sin dedupe/cadencia|Dedupe por request/canal/plantilla y frecuencia máxima|Métricas de contacto por persona|Pausar, corregir política y notificar|Messaging Owner|MEDIUM|AT-REQ-002
MDM-01|Proveedor duplicado/datos maestros incorrectos|Alta sin matching|Matching RFC/identificadores y review|Reporte de candidatos duplicados|Merge controlado con historial|Master Data Owner|HIGH|AT-MDM-001
VEND-01|Fraude/cambio de cuenta bancaria|Correo o contacto comprometido|Verificación fuera de banda, doble aprobación, retención primer pago|Alertas de cambio/primer pago|Congelar pagos, revalidar identidad e investigar|Treasury + Vendor Owner|CRITICAL|AT-BANK-001
PROC-01|Compra sin presupuesto/autorización|Solicitud omite workflow|Budget check y autoridad antes de compromiso|Revisión de compras directas|Bloquear y documentar excepción formal|Procurement + Budget Owner|HIGH|AT-PROC-001
PROC-02|Cotizaciones no comparables/selección sesgada|Datos incompletos|Plantilla común, criterios y trazabilidad|Analítica de desviaciones|Reevaluar y documentar excepción|Procurement|HIGH|AT-PROC-002
PROC-03|Orden cambia después de aprobación|Edición de PO aprobada|Versionado; cambios invalidan aprobación|Diff de versiones|Change order y nueva aprobación|Procurement|HIGH|AT-PROC-003
PROC-04|Pago sin recepción real|Factura sin GR/aceptación|Recepción obligatoria por categoría|Three-way match y conteo|Retener pago y solicitar acta|Warehouse/Requester|CRITICAL|AT-PROC-004
PROC-05|Factura no coincide con PO/recepción|Precio/cantidad/impuesto discrepante|Tolerancias configuradas y matching 3 vías|Cola de discrepancias|Corrección/nota de crédito y reaprobación|AP + Procurement|HIGH|AT-PROC-005
REV-01|Venta no registrada|Ventas fuera del sistema/integración caída|POS/order feed y secuencia diaria|Conciliar POS, CFDI, banco e inventario|Importar faltante y ajustar periodo|Revenue Ops|HIGH|AT-REV-001
REV-02|Ingreso sin evidencia de entrega/servicio|Falta aceptación|Control de entrega/desempeño|Cruce ventas vs evidencia|Revertir/reclasificar con aprobación|Accounting|HIGH|AT-REV-002
REV-03|Reconocimiento/corte equivocado|Confundir CFDI, cobro y devengo|Reglas versionadas por política|Cut-off testing|Ajuste reversible y revisión|Controller|HIGH|AT-REV-003
REV-04|Cancelación/nota no afecta operación origen|CFDI lifecycle sin relación|Relación CFDI y evento de origen obligatoria|Monitor de cancelaciones/sustituciones|Crear evento correctivo y recalcular impactos|Tax + Revenue|HIGH|AT-REV-004
AR-01|AR duplicado o faltante|Evento no idempotente|Clave única por hecho/obligación|AR vs ventas vs mayor|Reprocesar idempotente o ajuste controlado|AR Owner|HIGH|AT-AR-001
AR-02|Cobro aplicado a factura/cliente incorrecto|Referencia ambigua|Matching multivariable y umbral|Saldos no aplicados/anómalos|Desaplicar auditado y reaplicar|AR/Treasury|HIGH|AT-AR-002
AR-03|Cartera vencida no atendida|No hay owner/SLA|Aging y tareas automáticas|Reporte de vencimiento|Reasignar y actualizar seguimiento|Collections|MEDIUM|AT-AR-003
AR-04|Estimación incobrable inadecuada|Criterio no documentado|Política, supuestos y aprobación|Backtesting y revisión histórica|Ajuste autorizado|Controller|MEDIUM|AT-AR-004
EXP-01|Anticipo sin comprobar|Sin dueño/fecha límite|Anticipo ligado a persona y vencimiento|Aging de anticipos|Solicitar comprobación o reintegro|Expense Owner|MEDIUM|AT-EXP-002
EXP-02|Gasto personal/duplicado|Capturas múltiples o finalidad ausente|Política, UUID/hash, identidad y contexto|Anomalías por usuario/comercio/fecha|Rechazo, reintegro o reclasificación|Expense Approver|HIGH|AT-EXP-003
TAX-01|Perfil fiscal/régimen equivocado|Información desactualizada|Perfil versionado y fuente vigente|Revalidación y mismatch|Suspender cálculo y actualizar desde fuente válida|Tax Owner|CRITICAL|AT-TAX-001
TAX-02|Universo CFDI incompleto|Sync fallida/cursor roto|Cursor y control de cobertura por periodo|Conciliar conteos y lotes|Reintentar/importar; marcar cobertura incompleta|Tax Integration Owner|HIGH|AT-TAX-002
TAX-03|CFDI parseado incorrectamente|Parser o catálogo incorrecto|Schema validation y parser versionado|Corpus de XML y test de regresión|Rechazar lote y reprocesar|Tax Engineering|CRITICAL|AT-TAX-003
TAX-04|CFDI cancelado/sustituido ignorado|No se revisa lifecycle|Consultar estado según política|Conciliar estatus interno vs externo|Abrir caso y recalcular consecuencias|Tax Owner|HIGH|AT-TAX-004
TAX-05|IVA/retención incorrectos|Regla genérica o supuesto no verificado|Regla por régimen, entidad, operación y vigencia|Paper trail y conciliación tasa/base|Reabrir determinación y corregir declaraciones cuando proceda|Tax Specialist|CRITICAL|AT-TAX-005
TAX-06|Declaración marcada presentada sin acuse|Confundir envío con aceptación|Estados draft/submitted/accepted separados; exigir evidencia|Monitor de folio y acuse|Mantener estado unknown y consultar canal oficial|Tax Ops|CRITICAL|AT-TAX-006
TAX-07|Regla fuera de vigencia|Tabla normativa antigua|effective_from/to y selector por fecha|Regresión y reporte de versiones|Detener y recalcular con regla correcta|Regulatory Owner|CRITICAL|AT-RULE-001
TAX-08|Declaración no concilia con contabilidad|Bases faltantes|Bridge fiscal-contable|Diferencias por concepto/cuenta|Explicar diferencia y aprobar ajuste|Tax + Controller|HIGH|AT-TAX-007
PAY-01|Alta/baja/salario incorrecto|RH no sincroniza cambios|Historial con vigencia y aprobación|Nómina vs plantilla de empleados|Recalcular afectados|HR + Payroll|HIGH|AT-PAY-001
PAY-02|Incidencias duplicadas/faltantes|Reloj/archivos inconsistentes|IDs de fuente únicos y calendario|Resumen de anomalías|Corregir con evidencia|HR|HIGH|AT-PAY-002
PAY-03|Cálculo nómina incorrecto|UMA/tablas/vigencia desactualizada|Ruleset temporal con test cases|Comparar corridas y totales|Nueva corrida; no sobrescribir anterior|Payroll Specialist|CRITICAL|AT-PAY-003
PAY-04|CFDI nómina no corresponde a pago|Timbrado/dispersión discrepante|Conciliar corrida, CFDI y neto|CFDI vs pago vs banco|Corregir CFDI/pago con workflow|Payroll + Treasury|HIGH|AT-PAY-004
PAY-05|SUA/IMSS/INFONAVIT no concilia|Insumos/versiones diferentes|Guardar versión SUA, inputs, salida y pago|Cruce con nómina y recibos|Recalcular/importar y conciliar|Social Security Owner|HIGH|AT-PAY-005
BANK-01|Estado bancario duplicado/incompleto|Import repetido o cursor|Fingerprint, cursor y controles de total|Conteo y sumas de control|Reimportación versionada|Treasury|HIGH|AT-BANK-002
BANK-02|Depósito se clasifica como ingreso fiscal|Descripción bancaria ambigua|Separar origen bancario de naturaleza fiscal|Revisión de depósitos no identificados|Reclasificar con evidencia|Treasury + Tax|HIGH|AT-BANK-003
BANK-03|Matching bancario falso positivo|Match por importe solamente|Matching multivariable y umbrales|Muestreo/ratio reversas|Deshacer match auditado|Treasury|HIGH|AT-BANK-004
BANK-04|Traspaso propio duplica ingresos/egresos|No se identifica par|Matriz de cuentas propias y pairing|Detección de movimientos pareados|Reclasificar transferencia interna|Treasury|HIGH|AT-BANK-005
BANK-05|Pago marcado hecho ante timeout|Respuesta externa ambigua|Estados pending/unknown/confirmed; consulta por referencia|Conciliar con confirmación bancaria|No repetir ciegamente; investigar referencia|Treasury|CRITICAL|AT-BANK-006
GL-01|Cuenta incorrecta|Mapeo/IA equivocados|Mapeo versionado y revisión de cuentas nuevas|Análisis por cuenta inusual|Reclasificación por póliza correctiva|Controller|HIGH|AT-GL-001
GL-02|Póliza descuadrada|Redondeo/captura|NUMERIC y validación transaccional|Invariante de posting|Rechazar posting y corregir borrador|Accounting Engineering|CRITICAL|AT-GL-002
GL-03|Posting en periodo cerrado|Control solo UI|Validar periodo en servicio y DB|Intentos bloqueados y auditoría|Reapertura formal o periodo correcto|Controller|CRITICAL|AT-GL-003
GL-04|Posting duplicado por reintento|Cola at-least-once|Idempotency key por efecto financiero|Detección de event-to-post duplicado|Reversa y corregir consumidor|Accounting Engineering|CRITICAL|AT-GL-004
GL-05|Edición silenciosa de póliza posted|CRUD abierto|Immutable journal y role separation|Hash/bitácora/diff|Reversa/ajuste y respuesta a incidente|Controller + Security|CRITICAL|AT-GL-005
GL-06|Auxiliar difiere del mayor|Posting parcial o mapping|Actualización atómica o reconciliation outbox|Reconciliación diaria|Ajuste controlado y rerun|Accounting Ops|HIGH|AT-GL-006
INV-01|Inventario negativo/inexistente|Salida sin entrada|Origen obligatorio y política de negative stock|Conteo cíclico y stock ledger|Ajuste con causa y aprobación|Inventory Owner|HIGH|AT-INV-001
INV-02|Costo de inventario incorrecto|Métodos mezclados|Método versionado por entidad/item/periodo|Backtesting y conteo|Recalcular capas y ajustar|Cost Accountant|HIGH|AT-INV-002
ASSET-01|Depreciación duplicada|Corrida reejecutada|Unique asset-period-book-method-run|Comparar schedules|Reversa y corregir clave|Asset Owner|HIGH|AT-ASSET-001
ASSET-02|Depreciación fiscal/contable mezclada|Un schedule único|Books separados por finalidad|Conciliar bases|Reprocesar libro afectado|Tax + Accounting|HIGH|AT-ASSET-002
BUD-01|Gasto excede presupuesto|Validación posterior|Reserva/compromiso antes de orden|Budget vs commitment vs actual|Bloqueo o modificación presupuestaria formal|Budget Owner|HIGH|AT-BUD-001
GOV-01|Momentos contables públicos mal secuenciados|Usar perfil privado|Perfil gubernamental y regla CONAC versionada|Conciliación por momento/clasificador|Ajuste conforme regla pública|Government Controller|CRITICAL|AT-GOV-001
REP-01|Reporte no cuadra con ledger|Dataset separado/stale|Snapshot ledger y control totals|Comparar saldos y hash|Regenerar y retirar reporte|Reporting Owner|HIGH|AT-REP-001
CLOSE-01|Cierre con diferencias materiales|Checklist manual|Close engine con bloqueos|Close attestation y control tests|Reabrir formalmente y corregir|Controller|CRITICAL|AT-CLOSE-001
AUD-01|Hallazgo cerrado sin verificación|Owner se autoaprueba|Verificador independiente|Prueba de SoD y muestreo|Reabrir y reasignar|Internal Audit|HIGH|AT-AUD-001
RULE-01|Regla normativa no aprobada activa|Edición directa/IA|Draft-review-test-approve-release|Auditar regla aplicada y versión|Desactivar versión futura y recalcular drafts|Regulatory Owner|CRITICAL|AT-RULE-002
IDEM-01|Evento repetido crea doble efecto|Entrega al menos una vez|Inbox dedupe y unique effect key|Duplicate-effect tests|Reconciliar y corregir efecto|Platform Engineering|CRITICAL|AT-PLAT-001
OBS-01|Workflow falla silenciosamente|Sin DLQ/tracing|Retries limitados, DLQ, alertas y trace ID|Queue age y workflows atascados|Replay idempotente autorizado|SRE/Platform|HIGH|AT-PLAT-002
BACKUP-01|No recupera ledger/evidence|Backups no probados|Backups cifrados, RPO/RTO contractual|Restoration drills|Restaurar, reconciliar e investigar|SRE + Controller|CRITICAL|AT-PLAT-003
AI-01|IA inventa datos o prompt injection|Documento tratado como instrucción|Schema output, evidence refs, tools allowlist, sandbox|Eval set y source checking|Rechazar, poner en cuarentena y abrir caso|AI Platform Owner|HIGH|AT-AI-001
API-01|Reintento HTTP duplica operación|Cliente reintenta timeout|Idempotency-Key y replay semantics|Monitor de requests duplicados|Retornar recurso original|API Owner|HIGH|AT-API-001
'''
controls=[line.split('|') for line in CONTROLS.strip().splitlines()]
with (O/'control_matrix.csv').open('w',newline='',encoding='utf-8-sig') as f:
    w=csv.writer(f); w.writerow(['control_id','risk_or_error','root_cause','preventive_control','detective_control','corrective_action','control_owner','severity','automated_test_id']); w.writerows(controls)

# Technical artifacts are written in the next script chunk (DB dictionary, migrations, API, rule/event contracts, tests).
print(f'Created {len(rows)} task rows and {len(controls)} control rows in {O}')
