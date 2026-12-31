# NODALTRA — Confianza operativa, monitoreo continuo y agentes gobernados v1

**Workstream:** trust-first individual operations → evidence of value → bilateral interconnection  
**Branch:** feat/nodaltra-trust-first-monitoring-agents-v1-20261231  
**Parent:** PR #135, Phase II Intelligence Engine  
**State:** contract and validation layer; no production deployment, live external connector, customer grant persistence or cross-tenant data path.

## 1. Principio de producto

NODALTRA no empieza pidiendo al productor, comprador, proveedor, transportista o almacén que sustituya su sistema. Empieza por comprender y mejorar el sistema que ya utiliza.

La secuencia operativa es:

1. Mapear los sistemas existentes y los procesos confirmados por su propietario.
2. Establecer una línea base versionada: unidades, variables, controles críticos, resultados actuales, fuentes y cobertura.
3. Obtener consentimiento explícito y limitado por finalidad para monitoreo de solo lectura.
4. Observar continuamente, informar excepciones y explicar lo que falta sin mutar los sistemas fuente del cliente.
5. Demostrar valor individual medible y sustentado por evidencia; pedir al propietario que valide el resultado.
6. Emitir grants separados y estrechos para agentes, solo para las capacidades aprobadas.
7. Considerar una interconexión bilateral únicamente después de que ambas organizaciones hayan validado valor individual y aprobado el intercambio exacto.

Un registro, inicio de sesión, credencial de integración o conversación con un agente nunca prueba consentimiento ni autoridad.

## 2. Dos planos de monitoreo, no un motor duplicado

### M27 — monitoreo del ecosistema y de las fuentes

Accountant OS M27 sigue siendo responsable del monitoreo de fuentes legales, regulatorias, fiscales, contables, laborales, de seguridad, proveedores, dependencias, APIs y proveedores de IA. Gestiona descubrimiento, captura, verificación de autoridad, semántica temporal, análisis de impacto, pruebas de paquetes, aprobaciones, canary, rollout y monitoreo posterior al release.

M26 conserva la autoridad sobre reglas legales y de políticas aprobadas. M25 sigue siendo la frontera humana de decisión y aprobación para asuntos materiales o reservados.

### Monitoreo del sistema operativo del cliente

Esta nueva capa contractual describe los sistemas y procesos del cliente: ERP, inventario, hojas de cálculo, básculas, sensores, sistemas de calidad, software de transporte, contabilidad, registros manuales o módulos NODALTRA.

Registra estado del sistema, cobertura, frescura de fuentes, métricas operativas y evidencia. No duplica el monitoreo de fuentes M27 ni crea un segundo motor de reglas legales.

## 3. Línea base operativa del cliente

El contrato Operating System Baseline v1 registra:

- Contexto autenticado de tenant y sucursal, propietario y versión.
- Jurisdicción, industria, tipo de organización y códigos exactos de actividad.
- Sistemas existentes, rol de su propietario, tipo, modo de conexión, referencias de fuente, criticidad e intervalo esperado de observación.
- Pathways operativos que enlazan sistemas, roles participantes, clases de datos y puntos de control críticos.
- Métricas base con unidades explícitas, métodos de medición, valores iniciales y objetivos o rangos válidos.
- Política de monitoreo: ventana de observación, muestra mínima, SLO de frescura, umbral de completitud y disponibilidad.
- Consentimiento del propietario, finalidades aprobadas, clases de datos permitidas y referencia de retención.

V1 acepta únicamente integraciones read_only. Cuando un sistema no cuenta con una API soportada, el camino puede ser una declaración manual o ingesta controlada de archivos; debe etiquetarse como tal y no presentarse como una integración en vivo.

Las credenciales nunca deben aparecer en el contrato, prompt, evento, observación o log. Un conector conserva únicamente una referencia opaca a vault/secret. Los identificadores de tenant y sucursal dentro del contrato destinado al modelo son seudónimos; la autorización real usa los identificadores originales derivados del servidor.

## 4. Pathways por tipo de organización

| Participante | Camino operativo | Mediciones principales para la línea base |
|---|---|---|
| Productor | Campo/ciclo → cosecha → pesaje/calidad → lote → disponibilidad → venta | Rendimiento, proporción comercializable, merma, evidencia de calidad, conciliación de inventario e insumos de costo por unidad comercial |
| Comprador | Demanda → especificación → calificación de proveedor → recepción → aceptación → liquidación | Fill rate, rechazo, costo entregado, lead time y excepciones de liquidación |
| Proveedor | Catálogo/disponibilidad → cotización → confirmación → despacho → entrega/factura | Vigencia de cotización, fill rate, OTIF, variación de cantidad y lead time documentado |
| Transportista | Capacidad/ruta → solicitud → despacho → custodia/tránsito → prueba de entrega | OTIF, duración del tránsito, pérdida/daño y excursiones de temperatura cuando exista instrumentación |
| Almacén/procesador | Recepción → pesaje → clasificación → lote → almacenamiento/transformación → despacho | Conciliación de peso, merma, rendimiento de lote, condiciones de almacenamiento y tiempo de ciclo |

Estos son patrones de pathways, no plantillas universales impuestas al cliente. Cada organización confirma su secuencia real, terminología local, sistemas, medidas, unidades y propietarios antes de aprobar la línea base.

## 5. Qué significa confianza en el contrato

El evaluador deliberadamente no produce un puntaje opaco único. Devuelve estados explícitos:

- baseline_pending: falta aprobación de la línea base o consentimiento vigente.
- read_only_monitoring: la ventana, muestra o cobertura crítica es insuficiente.
- monitoring_degraded: una fuente crítica está obsoleta/no disponible, la completitud/disponibilidad está bajo el umbral o existe una anomalía crítica abierta.
- outcome_review_pending: hay monitoreo suficiente, pero falta evidencia de resultado.
- owner_review_pending: un resultado medido espera confirmación del propietario operativo.
- human_review_required: el propietario disputa la interpretación.
- value_not_proven: el resultado observado no satisface el objetivo.
- individual_value_validated: los pathways críticos satisfacen la política aprobada, los resultados coinciden con observaciones citadas y el propietario confirma el resultado.
- suspended: el consentimiento fue revocado o la línea base suspendida/retirada.

La validación de readiness únicamente permite iniciar una revisión de interconexión. Nunca concede acceso entre tenants, autoriza a un agente, modifica un inventario ni compromete una transacción.

Una observación tiene timestamps distintos observedAt y recordedAt. La frescura se calcula sobre la hora de medición y también sobre la hora de ingestión. Una carga tardía de una medición vieja no puede hacer que un dato obsoleto parezca actual. La resolución de una anomalía se registra en una observación posterior; la evidencia inmutable anterior se conserva.

## 6. Modelo de autorización de agentes

Cada capacidad de agente es un grant separado, versionado y con caducidad. La tupla exacta es:

tenant + agente + servicio/versión + sistema + pathway + recurso + clase de datos + finalidad + herramienta + acción + nivel de acción.

El grant también incluye aprobación maker-checker, roles humanos requeridos, límites de llamadas por ejecución/hora, registros y bytes de resultado, y metadatos de revocación. Las herramientas y acciones se comparan exactamente; no se heredan de un nombre de rol amplio.

### Niveles de acción

| Nivel | Significado v1 permitido | Control |
|---|---|---|
| L0 | Descubrir metadatos, cobertura y estado del sistema. | Sin lectura de registros comerciales. |
| L1 | Leer y analizar datos limitados al tenant. | Herramientas de solo lectura; reautorización en cada llamada. |
| L2 | Preparar cálculos, recomendaciones y borradores. | Sin efectos externos o de dominio. |
| L3 | Crear una propuesta para decisión humana. | Solo cola pendiente; una aprobación humana debe preceder a otro flujo comercial. |
| L4 | Ejecución comercial reversible. | No delegada en v1. Futuro requiere capacidad específica, compensación, runtime y aprobación. |
| L5 | Ejecución irreversible o legal/financieramente reservada. | Nunca delegada a agentes. Solo workflow humano/controlado por dominio. |

Ningún especialista recibe permisos de otro especialista. El orquestador central no puede llamar herramientas por cuenta de un especialista si el actor, tenant, servicio y grant exactos no autorizan esa llamada. Un prompt no crea autoridad.

La función authorizeAgentOperation es una prevalidación determinista. No persiste grants, no conoce el estado vivo de revocación, no cuenta cuotas atómicamente ni ejecuta una herramienta. Antes de cada invocación, la API de producción debe:

1. Derivar usuario, tenant y sucursal de la sesión autenticada y del resolver de membresía existente.
2. Revalidar membresía, rol, servicio y módulo habilitado.
3. Leer la versión actual del grant y su estado de suspensión/revocación.
4. Hacer match exacto de sistema, pathway, recurso, clase de datos, finalidad, herramienta, acción y nivel.
5. Reservar y aplicar límites por ejecución, hora, registros y bytes de forma atómica.
6. Invocar la API de dominio existente bajo authorizeScope y PostgreSQL RLS.
7. Registrar decisión, versión del grant, context ID, herramienta, tamaño de resultado, resultado y error sin almacenar secretos ni datos personales innecesarios.

Cualquier estado de autorización faltante, obsoleto o indisponible falla en cerrado.

## 7. Interconexión: dos empresas independientes, dos aprobaciones independientes

Un consentimiento de interconexión contiene:

- Tenant iniciador y contraparte.
- Servicio y versión, finalidad y dirección.
- Tipos de recurso, clases de datos permitidas y allowlist exacta de campos.
- Identidad y fecha de aprobación independientes para cada organización.
- Ventana de validez, límite de registros, suspensión y motivo de revocación.

Ambos readiness deben ser individual_value_validated para las organizaciones correspondientes. La dirección solicitada debe usar exactamente a esos dos participantes. Un consentimiento bidireccional no puede introducir una tercera organización.

Solo se aceptan estas clases de datos compartibles: catálogo de producto, disponibilidad de inventario, especificación de producto, resumen de calidad, cotización comercial, demanda agregada y anonimizada de comprador, capacidad logística y estado de entrega. Campos de identidad/contacto, fiscales, credenciales, datos personales/laborales, costo interno, margen y libro completo no son elegibles para este contrato de interconexión.

El consentimiento bilateral permite únicamente una proyección de datos estrechamente delimitada. **No** da acceso a una organización al tenant de la otra. Cada agente sigue necesitando su propio grant tenant-local y una decisión separada de autorización en el servidor.

El consentimiento puede caducar, suspenderse o revocarse. El runtime debe aplicar la revocación antes del siguiente intercambio; un consentimiento cacheado nunca puede extenderse más allá de su vigencia aprobada.

## 8. No objetivos explícitos de v1

Esta PR agrega validadores de contratos sin dependencias, gates deterministas de readiness/autorización, JSON Schemas y pruebas. Todavía no agrega:

- Persistencia PostgreSQL, tablas de eventos append-only, políticas RLS o migraciones para líneas base, observaciones, grants o consentimientos bilaterales.
- Un conector ERP/contabilidad/inventario/sensores en vivo o colector programado.
- Dashboard de monitoreo, entrega de alertas o UI de aprobaciones de propietario.
- Vault, broker OAuth o provisión de credenciales de conectores.
- Contadores atómicos de API/cuotas, consulta viva de revocación o enforcement runtime de tool calls.
- Proyección cross-tenant, matching marketplace, descubrimiento de compradores o acceso de agentes al tenant de la contraparte.
- Aprobación legal automatizada, activación autónoma de reglas, cambios de precio, órdenes de compra, pagos, compromisos de inventario, reserva de transporte o filing.
- Despliegue de producción o migración de producción.

Son tareas posteriores de integración, no capacidades asumidas silenciosamente. La siguiente etapa de integración debe persistir líneas base/observaciones/grants versionados con almacenamiento append-only y tenant-scoped, añadir UI de propietario/revisor y revalidación en la frontera de tools de la API existente, y solo después incorporar un conector read-only a la vez.

## 9. Condiciones de aceptación de esta capa contractual

- Campos desconocidos, sistemas/pathways/métricas/fuentes no registrados, tenant/versión erróneos, unidades incorrectas y fechas mal formadas fallan la validación.
- Conectores de escritura, credenciales en claro, reutilización para entrenamiento y compartición cross-tenant implícita son rechazados.
- Datos observados obsoletos, baja disponibilidad/completitud y anomalías críticas abiertas impiden validar confianza individual.
- La evidencia de resultado debe coincidir con la métrica aprobada, valor observado exacto, unidad y referencias de evidencia; el propietario debe confirmarla.
- Un grant requiere maker-checker, vencimiento, allowlists exactas y límites; L4/L5 se rechazan.
- L3 solo puede crear una propuesta pendiente de revisión humana. Todas las salidas de contrato mantienen side effects y canExecute en falso.
- La interconexión se deniega hasta que ambos estados de confianza individual pasen, los dos participantes/dirección coincidan, existan ambas aprobaciones y todo campo/clase solicitado esté dentro del consentimiento.
- Incluso una prevalidación de interconexión exitosa requiere un grant separado de agente y enforcement runtime de API.

## 10. Validación

Ejecutar:

~~~bash
npm --prefix packages/nodaltra-intelligence-contracts run check
~~~

El workflow CI dedicado parsea todos los schemas y ejecuta las pruebas Node.js deterministas. Esto valida contratos, no conectores externos en vivo, RLS de tenant ni aceptación de producción.
