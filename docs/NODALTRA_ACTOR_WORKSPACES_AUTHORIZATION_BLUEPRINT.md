# NODALTRA — arquitectura de espacios por actor y autorización granular

**ID:** NOD-SEC-WORKSPACE-001  
**Versión:** 1.0  
**Fecha de evaluación:** 30 de diciembre de 2026  
**Código inspeccionado:** main, commit 5358cc903d9709304f863ae9f8d1519bad1d556b  
**Base inspeccionada:** Supabase de producción, proyecto upjnqzfwujoebzwekpiw  
**Estado:** diseño de ingeniería y registro de brechas; no autoriza por sí mismo migraciones ni cambios de producción.

---

## 1. Decisión ejecutiva

NODALTRA debe evolucionar de una consola multiempresa organizada principalmente por módulos a una plataforma con **espacios de trabajo por actor**, manteniendo una única identidad autenticada y un motor común de autorización.

Los espacios principales serán:

1. Productor.
2. Comprador.
3. Proveedor.
4. Transportista / conductor.
5. Equipo interno, dividido por función: campo, producción, calidad, compras, logística y finanzas.
6. Administración de la organización.
7. Auditoría.

No se deben implementar como pestañas que únicamente oculten botones. Cada espacio es una proyección de operaciones permitidas por identidad, membresía, rol, relación con la contraparte, asignación del recurso y estado de la operación. La API y PostgreSQL deben imponer esas reglas aunque se invoque directamente un endpoint o se modifique el navegador.

**Modelo recomendado: RBAC + ReBAC + ABAC.**

- RBAC (Role-Based Access Control): define las capacidades generales de un puesto o función.
- ReBAC (Relationship-Based Access Control): verifica la relación del usuario u organización con el recurso: creador, comprador, vendedor, proveedor, transportista o persona asignada.
- ABAC (Attribute-Based Access Control): evalúa atributos del sujeto, recurso, acción y contexto: organización, sucursal, sensibilidad, estado, importe, vigencia, dispositivo o nivel de autenticación.

NIST define ABAC precisamente como decisiones que evalúan atributos del sujeto, objeto, operación y, cuando corresponde, entorno y reglas de relación. OWASP recomienda mínimo privilegio, denegación por defecto y comprobación de permisos en cada solicitud. Referencias completas en §12.

## 2. Método de investigación de ingeniería

La investigación se divide en cinco pasos reproducibles. El resultado de cada paso es una entrada obligatoria para el siguiente.

| Paso | Pregunta | Artefacto de ingeniería | Criterio de salida |
|---|---|---|---|
| A. Descubrimiento | ¿Qué actores, datos, endpoints y procesos existen realmente? | Inventario de actores, rutas, tablas, políticas y estados | Cada afirmación de capacidad tiene evidencia de código o base |
| B. Descomposición | ¿Qué necesita hacer cada actor, con qué información y límites? | Mapa de tareas, datos, decisiones y excepciones | Cada tarea tiene actor, objeto, acción, resultado y riesgo |
| C. Modelado | ¿Qué entidades, relaciones, estados y restricciones representan la necesidad? | Modelo de dominio, contratos y diccionario de permisos | Ninguna operación depende de campos ambiguos o IDs sin relación |
| D. Autorización | ¿Por qué este usuario puede leer o cambiar este recurso? | Matriz RBAC/ReBAC/ABAC y políticas RLS | Cada endpoint tiene reglas allow/deny comprobables |
| E. Pathway | ¿En qué secuencia se construye, valida y libera? | Backlog por fases, dependencias y pruebas de aceptación | No se promueve una fase con un riesgo P0 abierto |

Regla de investigación: no convertir una necesidad en una tabla inmediatamente. Primero se modelan el actor, el objeto, la acción, la relación, los estados y las reglas de conservación. Después se decide si la estructura requiere tabla nueva, extensión de una entidad existente, vista, función transaccional o solo un contrato de API.

## 3. Estado real auditado

### 3.1 Fundamentos ya existentes

La base tiene 87 tablas públicas. En la consulta de catálogo realizada durante esta evaluación, las 87 tenían RLS habilitado y FORCE RLS, y ninguna aparecía sin esas dos propiedades. El rol runtime nodaltra_app ya había sido verificado como NOSUPERUSER y NOBYPASSRLS. Este es un fundamento sólido, pero no equivale a separación por trabajador.

Existen:

- Identidad Supabase, cookies HttpOnly/Secure/SameSite, membresías y selección organización/sucursal.
- Cinco roles base: owner, manager, operator, producer y viewer.
- Asignaciones de rol con alcance tenant o location.
- Invitaciones vinculadas al correo, con expiración y revocación.
- Productores, unidades productivas, ciclos, lotes, hatos y animales.
- Ofertas, demandas, matching, pedidos B2B, reservas y fulfillments.
- Proveedores internos, artículos de proveedor, compras y recepciones.
- Transportistas internos, rutas, paradas, envíos y eventos.
- Pagos, eventos de pago y conciliación.
- Solicitudes Acompaña y reportes privados del productor.
- Resolución de problemas, observaciones, intervenciones y tareas.
- Eventos de dominio, outbox y observabilidad de flujos.

La red B2B tiene un control de relación valioso: las órdenes, líneas y fulfillments distinguen comprador y vendedor y sus políticas RLS permiten lectura a participantes, no a cualquier tenant. Las ofertas y demandas también separan propietario y lectura pública explícita. Los reportes privados del productor distinguen autor, equipo y acceso sensible.

### 3.2 Brechas confirmadas

| Hallazgo | Evidencia actual | Riesgo / consecuencia |
|---|---|---|
| No hay perfiles de acceso para comprador, proveedor o transportista | Solo existen cinco roles base. Buyer/seller aparecen en órdenes B2B, no como roles de membresía | No hay experiencia ni autorización específica por actor externo |
| Productor no es todavía un rol de operación integral | El rol producer tiene field.intake.submit, agro.public_demand.read y agro.reference.read | No equivale a gestionar unidades, lotes, hatos, oferta y trazabilidad propia |
| Roles genéricos demasiado amplios | operator y viewer tienen finance.read, logistics.read, procurement.read y b2b.read | Una persona de operaciones o solo lectura puede ver ámbitos financieros/comerciales innecesarios |
| No existe asignación de recursos a empleados | membership_role_bindings limita el alcance a tenant o location | Un operador con permiso de lectura de sucursal puede ver todos los registros de esa clase en la sucursal |
| Proveedor es un registro interno | nodaltra_supplier_accounts y nodaltra_supplier_items pertenecen al tenant comprador | No existe portal externo que limite al proveedor a sus propias órdenes y documentos |
| Transportista es un registro interno | nodaltra_carriers y sus envíos están bajo tenant/location del cliente | No existe identidad de transportista ni acceso solo a rutas/envíos asignados |
| Finanzas usa scope de sucursal | payments y reconciliations se consultan por tenant_id + location_id | Falta separación por cartera, contraparte, campo sensible y función de aprobación |
| La auditoría de acceso no tiene dominio propio | Hay eventos de negocio y observabilidad; no se observó tabla dedicada a decisiones de seguridad y cambios de autorización | Cuesta reconstruir quién concedió acceso, quién consultó datos sensibles y por qué |
| MFA no se aplica como condición de autorización | El verificador de JWT conserva amr, pero el flujo de autorización no exige step-up para acciones sensibles | La contraseña/sesión ordinaria es suficiente para acciones de alto impacto |
| Navegación B2B no refleja todos los permisos | agro-network se muestra al activar el módulo; el render del shell no verifica b2b.read antes de añadir esa pestaña | Puede aparecer una pestaña que luego falle con 403 |

### 3.3 Fotografía de membresías (agregada)

En la consulta agregada a producción se observó una membresía activa con un binding owner a nivel tenant y ninguna invitación registrada. No se consultaron nombres, correos ni otros datos personales. Esto reduce el riesgo inmediato de cambiar permisos de trabajadores existentes, pero no elimina la necesidad de preservar compatibilidad ni de probar las nuevas políticas con usuarios sintéticos.

**Conclusión:** el aislamiento entre organizaciones está mucho más maduro que el aislamiento entre personas de una misma organización y el acceso de socios externos. El siguiente salto de seguridad debe centrarse en permisos por trabajo, por relación comercial y por recurso asignado, no en añadir más pestañas al shell actual.

## 4. Modelo objetivo de actores y espacios

Un espacio es una experiencia de trabajo, no una identidad paralela. Una misma persona puede ser productora en su empresa y compradora en una cooperativa, o pertenecer a dos organizaciones. El sistema debe permitir cambiar de contexto explícitamente sin mezclar datos ni acumular permisos de forma implícita.

### 4.1 Matriz funcional

| Espacio / actor | Puede ver | Puede hacer | No debe ver ni hacer |
|---|---|---|---|
| Productor | Sus unidades, ciclos, lotes, hatos, mermas, calidad, disponibilidad, pedidos propios, entregas y saldo de sus operaciones | Registrar producción, pérdidas, calidad, publicar oferta propia, responder pedidos y confirmar datos | Lotes de otro productor, demanda privada de otros compradores, reportes privados ajenos, margen interno de un comprador |
| Comprador | Catálogo/ofertas publicadas, sus demandas, matches, órdenes en las que participa, entregas, recepción y cuentas por pagar propias | Crear demanda, solicitar oferta, crear pedido, cancelar dentro de las reglas, registrar recepción/discrepancias | Inventario privado del vendedor, demanda privada de otros compradores, notas internas del proveedor |
| Proveedor externo | Su perfil, productos que ofrece y órdenes dirigidas a su organización, plazos, recepciones, documentos y estado de pago que le concierne | Aceptar/rechazar o confirmar una orden dirigida a él, prometer entrega, actualizar despacho y adjuntar documento permitido | Otros proveedores del comprador, órdenes de otro proveedor, pagos ajenos, lista de clientes de la organización compradora |
| Transportista / conductor | Solo rutas, paradas y envíos explícitamente asignados; destinatario y contacto mínimo necesario | Confirmar llegada, tránsito, incidencia, entrega y prueba de entrega | Precio de compra/venta, margen, otros pedidos, cuentas por cobrar/pagar, rutas no asignadas |
| Operador de producción | Unidades/ciclos/lotes y tareas que le asignaron | Capturas de campo, producción, conteos, tareas y eventos permitidos | Finanzas, proveedores, otras sucursales y lotes no asignados salvo concesión explícita |
| Técnico de campo | Casos asignados, datos productivos necesarios, evidencias y recomendaciones | Observar, registrar hallazgos, proponer intervención y cerrar tareas con evidencia | Datos personales no necesarios, reportes restringidos no asignados, precios/márgenes del comprador |
| Calidad / trazabilidad | Lotes asignados, requisitos, pruebas, documentos y eventos de trazabilidad | Registrar inspección, retener/liberar según autoridad, agregar evidencia | Cambiar precio/orden/pago; borrar evidencia o modificar historial |
| Compras | Proveedores y órdenes dentro de la cartera asignada | Solicitar cotización, crear/editar borrador, recibir y conciliar cantidad | Aprobar su propia orden cuando aplique maker-checker; finanzas no vinculadas |
| Logística interna | Transportistas, rutas y envíos asignados a su función/sucursal | Planificar, despachar, asignar conductor y gestionar excepciones | Ver importes financieros no requeridos; alterar la orden comercial o el acuerdo de precio |
| Finanzas — registro | Operaciones con efecto financiero de su cartera | Registrar adeudo, pago externo reportado y evidencia | Aprobar su propio registro si aplica doble control; inventario operativo sin necesidad |
| Finanzas — aprobación | Excepciones, importes y expedientes que requieren aprobación | Aprobar/rechazar según umbrales, reversar con motivo y auditar | Operar el proceso físico como si hubiera ejecutado una transferencia |
| Gerencia / propietario | Paneles agregados y expedientes necesarios para gobernar la organización | Administrar miembros, roles, sucursales, reglas, módulos y aprobaciones autorizadas | El acceso a reportes restringidos de seguridad sigue exigiendo permiso explícito |
| Auditor | Historial y evidencia definida para su revisión | Consultar, exportar dentro de alcance y registrar hallazgos | Mutar pedidos, lotes, pagos, permisos o evidencia original |

### 4.2 Roles de plantilla que faltan

Mantener owner y manager como roles administrativos. Sustituir la idea de un operator/viewer universal por roles de trabajo más específicos:

- producer
- buyer
- supplier_portal
- carrier_driver
- production_operator
- field_advisor
- quality_inspector
- procurement_clerk
- procurement_approver
- logistics_dispatcher
- finance_clerk
- finance_approver
- auditor_readonly

Los códigos anteriores son plantillas objetivo, no nombres que deban insertarse a ciegas. Antes de sembrarlos se debe definir qué permiso de negocio habilita cada uno y qué recursos pueden alcanzar. No debe existir un “operator” genérico con finanzas, compras, logística y B2B por defecto.

## 5. Arquitectura de autorización

### 5.1 Contexto de decisión

Cada solicitud protegida debe evaluarse con el siguiente contexto inmutable construido en el servidor:

- Sujeto: user_id, membership_id, estado de membresía, rol, asignación y nivel MFA.
- Organización: tenant_id y location_id activos.
- Espacio: contexto de trabajo autorizado, no un valor libre del navegador.
- Acción: permiso exacto, por ejemplo consultar, crear, asignar, aprobar, cerrar o exportar.
- Recurso: tipo, ID, tenant/location, propietario, clasificación y estado.
- Relación: creador, buyer, seller, supplier, carrier, assigned_to o participante.
- Entorno: hora/validez, sesión, dispositivo y nivel de riesgo cuando la operación lo requiera.

Una pestaña o variable localStorage no es una fuente de autorización.

### 5.2 Regla general de allow

Una solicitud se permite solo cuando se cumplen simultáneamente:

1. Sesión válida y no revocada.
2. Membresía activa dentro de la organización seleccionada.
3. Scope tenant + location autorizado.
4. Rol con el permiso mínimo requerido para la acción.
5. Relación demostrable con el recurso o asignación vigente.
6. Estado del recurso compatible con la transición solicitada.
7. Campos de lectura/escritura permitidos para ese actor.
8. MFA o step-up cuando la clasificación/operación lo requiera.

Cualquier condición no comprobada produce denegación por defecto. Los IDs enviados por el navegador sirven para identificar la solicitud, nunca para probar la relación o propiedad.

### 5.3 Ejemplos de decisiones

| Solicitud | Condición requerida |
|---|---|
| Productor abre lote L | L pertenece a tenant/location del productor o existe asignación explícita de lectura |
| Comprador abre pedido O | El tenant/location actual es buyer de O |
| Vendedor responde pedido O | El tenant/location actual es seller de O y el estado permite la decisión |
| Proveedor abre orden OC | Existe relación comercial activa y la orden está dirigida a ese proveedor; el usuario pertenece al tenant proveedor |
| Conductor abre envío S | S tiene asignación vigente a su usuario/membresía o a su equipo de transporte |
| Finanzas consulta pago P | Tiene permiso financiero y P pertenece a su cartera/organización; la respuesta excluye campos bancarios no autorizados |
| Finanzas aprueba P | Además de lo anterior, permiso de aprobación, estado correcto, umbral permitido y step-up; opcionalmente distinta persona que lo registró |
| Auditor exporta expediente | Asignación de auditoría vigente, alcance, motivo y evento de auditoría |

### 5.4 Separación visual y rutas

Experiencias separadas recomendadas en el mismo Worker:

- /productor
- /comprador
- /proveedor
- /transportista
- /equipo/campo
- /equipo/compras
- /equipo/logistica
- /equipo/finanzas
- /administracion
- /auditoria

Pueden compartir componentes, diseño y sesión, pero cada punto de entrada debe cargar su propia navegación, consultas, vistas y formularios. El servidor decide qué rutas están disponibles. Un usuario con más de un rol ve un selector de espacios autorizados y entra a uno por vez. La selección nunca cambia las autorizaciones reales ni aumenta los permisos.

## 6. Datos y esquemas objetivo

No crear todas las tablas a la vez. Primero aprobar los modelos y sus relaciones.

### 6.1 Catálogo de permisos y plantillas

Mantener los permisos como códigos estables, agrupados por dominio/acción/recurso. Crear una definición versionada de:

- permission_code
- domain
- action
- resource_type
- data_classification
- description
- risk_level
- requires_step_up
- policy_version

Las plantillas de rol deben ser versionadas y probarse antes de asignarse. Los propietarios pueden asignar plantillas; la edición libre de permisos se reserva para una fase posterior con controles de cambio, revisión y rollback.

Ejemplos de códigos futuros:

- agro.unit.read.own / agro.unit.manage.own
- agro.lot.read.own / agro.lot.manage.own
- b2b.demand.read.own / b2b.demand.manage.own
- b2b.offer.read.public / b2b.offer.manage.own
- procurement.order.read.assigned / procurement.order.create / procurement.order.approve
- supplier.order.read.assigned / supplier.order.confirm
- logistics.shipment.read.assigned / logistics.shipment.update_assigned / logistics.proof.create
- finance.payment.read.summary / finance.payment.read.detail / finance.payment.record / finance.payment.approve / finance.reconcile
- audit.event.read.assigned / audit.export

Evitar que un permiso como finance.read signifique automáticamente “ver todas las cuentas, detalles y contrapartes”.

### 6.2 Relaciones entre organizaciones

El comprador y el vendedor ya se modelan como participantes en órdenes B2B. Esa base debe mantenerse. Para el portal de proveedor y transportista hace falta una relación verificable entre organizaciones:

**Business relationship (concepto):**
- relationship_id
- tenant_id / location_id de la organización que crea la relación
- counterparty_tenant_id / location_id si el socio ya pertenece a NODALTRA
- relationship_type: supplier, carrier, commercial_partner u otro aprobado
- status: pending, active, suspended, expired, terminated
- validity: starts_at, expires_at
- requested_by, accepted_by, approved_by
- external_reference opcional y mínimo

No se debe convertir al usuario del proveedor en una membresía del tenant comprador. La empresa proveedora conserva su propio tenant, sus propios administradores y sus empleados. Una relación activa permite consultar únicamente las órdenes o documentos dirigidos a ella. La misma lógica aplica al transportista.

Si un proveedor aún no tiene tenant, la incorporación debe ser un flujo explícito de invitación/conexión y aceptación de la contraparte, no una invitación a todo el tenant del comprador.

### 6.3 Asignación de trabajo

Las asignaciones deben referenciar recursos reales y tener vigencia/revocación. Evitar una columna assigned_to de texto como único control de seguridad.

Primera prioridad:

- nodaltra_shipment_assignments: shipment, membership/driver, carrier relationship, role_on_shipment, assigned_by, starts_at, expires_at, revoked_at, status.
- nodaltra_purchase_order_assignments: purchase order, membership, work role, assigned_by, validity/status.
- nodaltra_field_case_assignments: case, membership, work role, validity/status.

Agregar otras relaciones solo cuando un pathway las necesite. Toda asignación debe validar que usuario y recurso pertenecen al tenant/location correcto o a la relación externa autorizada. Crear índices compuestos por tenant, location, member, resource y estado.

### 6.4 Auditoría de seguridad

Crear un registro de auditoría distinto de los eventos comerciales y de observabilidad:

- actor_user_id y membership_id
- tenant/location
- action, resource_type y resource_id
- decisión allow/deny y reason_code
- policy_version / role_template_version
- request_id, occurred_at
- MFA/step-up context cuando aplique
- before/after diff seguro para cambios administrativos; nunca contraseñas, tokens o documentos completos

La tabla debe ser append-only para el rol runtime, con exportación controlada y retención documentada. No almacenar IP completa, geolocalización precisa ni información sensible sin finalidad y evaluación de riesgo.

### 6.5 Clasificación de datos y campos

Separar al menos:

- Público de mercado: oferta publicada y campos autorizados.
- Operativo interno: asignaciones, instrucciones, disponibilidad, notas internas.
- Comercial confidencial: precios negociados, márgenes, descuentos, condiciones.
- Financiero restringido: cuentas, documentos de pago, conciliaciones, datos bancarios.
- Personal: identidad, correo, teléfono, datos de contacto.
- Sensible/restringido: reportes de seguridad, denuncias e información cuya revelación pueda poner en riesgo a una persona.

La API debe serializar una proyección segura para cada persona/uso. No exponer todas las columnas y confiar en que la interfaz oculte algunas.

## 7. Pathways de implementación

### P0 — Cerrar brechas actuales de autorización (bloqueo de release)

1. Corregir visibilidad de Red B2B: la navegación debe requerir tanto módulo habilitado como b2b.read; los endpoints siguen siendo autoridad.
2. Definir una matriz exacta de permisos para todas las rutas de economic-network, agro-network, field y members.
3. Auditar y retirar gradualmente finance.read de operator y viewer genéricos, después de clasificar las cuentas activas y ofrecer una función summary limitada.
4. Dividir lectura de resumen, lectura de detalle, registro, aprobación y exportación financiera.
5. Agregar pruebas explícitas de deny para cada endpoint; no limitarse a probar el camino permitido.
6. Añadir trazas de autorización denegada sin información sensible.

**Aceptación:** un usuario sin permiso recibe 403 o 404 consistente; no puede consultar por API aunque altere la interfaz, cambie IDs o construya solicitudes manuales.

### P1 — Motor de autorización y roles internos

1. Publicar catálogo versionado de permisos.
2. Añadir plantillas para campo, producción, calidad, compras, logística, finanzas y auditoría.
3. Añadir asignaciones por recurso para pedidos, envíos, expedientes y tareas.
4. Enforce en API y en RLS. El cliente no elige membership_id, role_id, resource owner o assignment target fuera de los comandos autorizados.
5. Implementar selector de espacio calculado desde permisos activos y contexto elegido.
6. Registrar cambios de rol, asignaciones, revocaciones y lecturas de datos de alto riesgo.

**Aceptación:** un empleado de logística solo puede ver las rutas/envíos de su cartera asignada; un auxiliar financiero no puede aprobar si no tiene permiso de aprobación.

### P2 — Espacios de productor y comprador

1. Separar sus vistas y rutas.
2. Productor: unidades, ciclos, lotes, hato, pérdidas, calidad, trazabilidad, oferta propia, pedidos de los que es vendedor.
3. Comprador: demandas, ofertas públicas, matches propios, pedidos en los que es comprador, recepción, discrepancias y pagos propios.
4. Preservar al productor como tenant owner de sus datos. Si una persona compra y produce, puede cambiar de espacio sin unir sus operaciones.

**Aceptación:** pruebas entre dos productores y dos compradores demuestran que ninguno ve datos privados ajenos; las órdenes B2B solo son visibles a los participantes.

### P3 — Portal externo de proveedores

1. Completar la relación buyer–supplier y aceptación bilateral.
2. Incorporar a proveedor como tenant independiente o contraparte externa gobernada.
3. Invitar a usuarios bajo la organización del proveedor, no bajo la del comprador.
4. Presentar solo órdenes dirigidas a ese proveedor, líneas, plazos, recepciones, documentos e importes debidos cuando estén permitidos.
5. Validar cambios de orden, promesa de entrega, envío y documentación con estados auditables.

**Aceptación:** un proveedor no puede enumerar ni leer órdenes de otro proveedor aunque conozca sus IDs.

### P4 — Portal de transportista/conductor

1. Relacionar transportista con empresa cliente y usuario autorizado.
2. Asignar rutas/envíos individualmente.
3. Proyectar dirección, contacto y ventana de entrega mínimos.
4. Capturar salida, llegada, incidencia y prueba de entrega, con timestamp, actor y evidencia.
5. Excluir precios, notas internas, pagos y datos de otras rutas.

**Aceptación:** un conductor obtiene 404/403 al consultar un shipment no asignado; al revocarse la asignación, pierde acceso en la siguiente solicitud.

### P5 — Seguridad reforzada, privacidad y gobernanza

1. MFA/step-up para administración, permisos, aprobación financiera, exportaciones y accesos sensibles.
2. Separar registro y aprobación de compras/pagos cuando el riesgo/importe lo justifique.
3. Auditoría append-only de decisiones de acceso y cambios de autorización.
4. Política de sesión, revocación rápida y revisión periódica de roles/asignaciones.
5. Inventario de datos personales, finalidades, aviso de privacidad, plazos de conservación/supresión, ARCO, atención de incidentes y contratos con encargados.
6. Documento de seguridad y capacitación por responsabilidad.

**Aceptación:** existe evidencia de quién otorgó y retiró acceso; se puede investigar una lectura sensible, cambio de permiso y exportación; los procesos de privacidad tienen responsables y plazos documentados.

### P6 — Release seguro

1. Crear dos tenants y varias sucursales sintéticas.
2. Crear usuarios sintéticos por actor y recurso asignado/no asignado.
3. Aplicar migraciones aditivas en staging aislado.
4. Ejecutar pruebas de autorización en API y SQL con nodaltra_app, incluyendo SELECT/INSERT/UPDATE/DELETE y RETURNING.
5. Ejecutar pruebas de BOLA, BOPLA, escalamiento vertical/horizontal, enumeración, IDOR, estados inválidos, sesión revocada, invitación expirada y abuso de flujo.
6. Verificar backup, restore, /readyz y smoke de cada espacio.
7. Promover el mismo SHA aprobado a producción; activar roles y portales gradualmente.

**Aceptación:** ningún caso de acceso cruzado no autorizado queda abierto; el test report incluye resultado y evidencia por matriz de permiso.

## 8. Pruebas mínimas de aislamiento

Crear al menos estos sujetos sintéticos:

- T-A: propietario, productor, trabajador de campo, encargado de compras, auxiliar de finanzas, aprobador financiero y dispatcher.
- T-B: productor/vendedor externo.
- T-C: comprador externo.
- T-D: proveedor externo.
- T-E: transportista con dos conductores.
- Cada tenant con dos locations; un conductor con un envío asignado y uno no asignado.

Probar:

| Prueba | Resultado esperado |
|---|---|
| T-A consulta una unidad de T-B | Denegado |
| Productor A intenta editar lote B | Denegado |
| Comprador C consulta demanda privada de comprador B | Denegado |
| Comprador C consulta pedido en que no es parte | Denegado |
| Vendedor B consulta su pedido aceptado | Permitido |
| Proveedor D consulta PO dirigido a D | Permitido, proyección reducida |
| Proveedor D consulta PO dirigido a otro proveedor | Denegado |
| Conductor E consulta envío asignado | Permitido, campos mínimos |
| Conductor E consulta envío no asignado | Denegado |
| Auxiliar de finanzas intenta aprobar pago | Denegado |
| Aprobador financiero registra y aprueba su propio pago | Según maker-checker: denegado cuando la regla requiera separación |
| Usuario suspendido intenta operar | Denegado inmediatamente |
| Usuario de sucursal 1 cambia header a sucursal 2 | Denegado si no tiene membresía/permisos allí |
| Cliente añade tenant_id, owner_id o permission_code al body | Rechazado/ignorado; el servidor deriva contexto |
| Se revoca un assignment de envío | Acceso denegado en la siguiente solicitud |
| RLS se consulta sin app context | Cero filas |
| Se prueba un ID válido de otro tenant | 404/403 sin revelar su existencia |

Ningún test debe utilizar datos personales reales o ejecutar pruebas destructivas en producción.

## 9. Dependencias, riesgos y decisiones

| Decisión | Motivo |
|---|---|
| Mantener tenant/location como primera frontera | Ya está implantada y probada en RLS |
| Añadir relaciones y asignaciones por recurso | La pertenencia a una sucursal no significa necesidad de ver cada expediente |
| Mantener a proveedores y transportistas en su tenant propio | Evita crear membresías excesivas en el tenant del cliente |
| Construir las pestañas después del contrato de autorización | La vista no debe definir ni simular seguridad |
| No eliminar roles actuales en la primera migración | Evita bloquear la única membresía owner o cualquier invitación posterior |
| No activar automáticamente MFA o step-up sin flujo de recuperación probado | Evita bloquear al propietario; debe existir bootstrap y recovery seguro |
| No crear acceso financiero externo hasta cerrar relación y propiedad de documentos | Los datos de pago y conciliación tienen riesgo superior |
| No introducir microservicios ni proveedor de autorización de pago | Mantener el stack actual; hacer el primer paso en Hono/PostgreSQL/RLS |

### Dependencias previas a P3/P4

- Identidad y memberships propias de cada socio.
- Relación bilateral activa entre organizaciones.
- Recursos con estado y owner consistentes.
- Asignaciones y revocación inmediata.
- Serializer de campos y audit event.
- RLS con política participant + assignment.
- Pruebas cross-tenant para el socio externo.

## 10. Requisitos de seguridad y privacidad

La revisión está alineada con OWASP ASVS 5.0, especialmente V8: documentación de permisos, acceso por función, objeto y campo, enforcement en capa de servicio y controles multi-tenant. Para NODALTRA recomiendo usar V8 nivel 1 y 2 como objetivo verificable del primer release de espacios. Las medidas de nivel 3 (contexto de entorno/riesgo adaptativo) se incorporan para funciones de alto riesgo cuando exista su señal técnica.

La LFPDPPP expedida el 20 de marzo de 2025 exige medidas administrativas, técnicas y físicas; que el diseño tome en cuenta riesgo, sensibilidad y consecuencias; actividades de inventario, análisis de riesgo, análisis de brecha, plan de trabajo, revisión, capacitación y documentación de seguridad. Este blueprint sirve como insumo técnico, no como dictamen legal ni como prueba de cumplimiento. Debe definirse con asesoría jurídica si cada tenant actúa como responsable o encargado para cada tratamiento.

## 11. Criterios de terminado (DoD)

Un espacio no se considera implementado porque aparece en el menú. Debe cumplir:

- Actor, entidad, tareas, datos, campos y acciones definidos.
- Permisos y relaciones documentados y versionados.
- Lista de endpoints y funciones cubiertos.
- Proyección de datos limitada a ese actor.
- RLS y grants alineados con el contrato.
- Pruebas allow/deny de API y PostgreSQL.
- Revocación y expiración probadas.
- Eventos de auditoría para mutaciones y accesos de alto riesgo.
- UX mobile-first y accesible con estados vacíos/error/cargando.
- Operación completa demostrada con datos sintéticos desde alta hasta cierre.
- Backup/restore y rollback probados antes de liberar migraciones.
- Documentación de soporte y privacidad actualizada.

## 12. Investigación y referencias

Normas y guías consultadas el 30 de diciembre de 2026:

- [NIST SP 800-162 — Guide to ABAC](https://csrc.nist.gov/pubs/sp/800/162/upd2/final): autorización mediante atributos de sujeto, objeto, acción y contexto.
- [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html): mínimo privilegio, deny by default, validación en cada solicitud, uso de ABAC/ReBAC, logging y pruebas.
- [OWASP ASVS 5.0 — V8 Authorization](https://github.com/OWASP/ASVS/blob/master/5.0/en/0x17-V8-Authorization.md): autorización por función, recurso, campo, capa de servicio y tenant.
- [OWASP API Security Top 10 2023](https://api-security.owasp.org/editions/2023/en/0x11-t10/): BOLA, BOPLA, Broken Function Level Authorization y abuso de flujos sensibles.
- [PostgreSQL Row Security Policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html): política por fila y comando, default deny, FORCE RLS y excepciones BYPASSRLS/superuser.
- [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security): grants y políticas por operación y pruebas SQL de allow/deny.
- [NIST SP 800-218 SSDF](https://csrc.nist.gov/pubs/sp/800/218/final): prácticas de desarrollo seguro durante el ciclo de vida.
- [LFPDPPP — DOF 20-03-2025](https://www.dof.gob.mx/nota_detalle.php?codigo=5752569&fecha=20/03/2025): artículos 25–30 sobre medidas de seguridad, análisis de riesgo/brecha, plan, monitoreo, capacitación y documento de seguridad.

---

## Resultado de la evaluación

**La infraestructura multi-tenant ya tiene RLS robusto por organización y sucursal. La siguiente etapa no es duplicar tablas ni diseñar cinco logins: es agregar autorización por actor, relación y recurso, y después proyectarla en espacios independientes.**

Orden recomendado: **P0 autorización actual → P1 workforce y asignaciones → P2 productor/comprador → P3 proveedor → P4 transportista → P5 auditoría/MFA/privacidad → P6 pruebas y release.**

No se proponen escrituras de datos reales, cambios de roles existentes ni migraciones de producción en esta fase documental.
