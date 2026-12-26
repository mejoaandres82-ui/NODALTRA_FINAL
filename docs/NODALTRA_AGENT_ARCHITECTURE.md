# NODALTRA — agentes LLM y ruta de coste cero

**Fecha de evaluación:** 26 de diciembre de 2026  
**Estado:** primera integración ejecutable en la rama \`feat/nodaltra-acompana-field-guidance-main\`.  
**Objetivo:** habilitar asistencia conversacional y herramientas de dominio sin añadir inicialmente una factura de inferencia ni una infraestructura de agentes separada.

## 1. Decisión de arquitectura

La primera versión usa **Cloudflare Workers AI mediante el binding nativo \`env.AI\`**, conectado al Worker Hono que ya sirve NODALTRA Edge API. Modelo inicial configurable:

\`@cf/google/gemma-4-26b-a4b-it\`

El agente usa una interfaz compatible con function calling:
- el modelo propone una herramienta y argumentos JSON;
- el servidor valida la llamada y la compara con la allowlist de permisos de la sesión;
- la herramienta consulta una API interna con scope de tenant/sucursal;
- el resultado vuelve al modelo como dato, no como instrucción;
- el modelo entrega una respuesta breve o propone abrir un formulario guiado;
- el envío real sigue bajo consentimiento y confirmación de la persona.

**No se instala LangChain, LangGraph, Mastra ni un SDK adicional en el Worker inicial.** La integración usa el runtime disponible y mantiene el bundle y la superficie de dependencias pequeños.

El plan Free de Workers AI incluye una asignación diaria total de 10,000 Neurons compartida por la cuenta. No representa 10,000 conversaciones. El coste depende del modelo y tokens. Cuando se supera la asignación, las inferencias fallan en Free hasta el siguiente reinicio diario; para consumir más se requiere Workers Paid, que factura por encima del cupo gratuito. Por eso el agente conserva un camino determinista de respaldo. La integración no garantiza IA ilimitada ni un coste cero si la cuenta cambia a Paid. Consultar condiciones actuales: https://developers.cloudflare.com/workers-ai/platform/pricing/

Modelo y function calling: https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/  
Binding nativo: https://developers.cloudflare.com/workers-ai/configuration/bindings/

La configuración actual expone el binding AI y el nombre del modelo desde \`cloudflare.config.ts\`. El binding de desarrollo \`remote: true\` usa la cuenta real y por tanto consume su cuota real incluso durante desarrollo remoto. Para desarrollo sin inferencia, dejar el binding ausente produce el fallback local.

## 2. Repositorios evaluados

Datos consultados en GitHub el 26-12-2026. Las estrellas cambian; no son una medida de seguridad ni sustituyen la revisión de código y licencia.

| Proyecto | Licencia verificada | Estrellas aprox. | Decisión |
|---|---|---:|---|
| https://github.com/cloudflare/agents | MIT | 6.3k | Adoptar patrones de agentes persistentes y estado cuando exista un caso que realmente necesite Durable Objects. No instalar todavía. |
| https://github.com/langchain-ai/langgraphjs | MIT | 3.5k | Reservar para workflows con estado, reintentos, branching y supervisión entre especialistas. No instalar en el camino crítico actual. |
| https://github.com/openai/openai-agents-js | MIT | 4.2k | Referencia para handoffs, guardrails, herramientas y trazas. No acoplar el runtime a un proveedor de modelos. |
| https://github.com/ollama/ollama | MIT | 191k | Adaptador local alternativo cuando exista una computadora/servidor que pueda alojar el modelo. Inferencia local sin tarifa por token, pero no sin coste de hardware/energía. |
| https://github.com/huggingface/smolagents | Apache-2.0 | 31k | Útil para laboratorios Python y agentes de datos aislados; no para el Worker TypeScript de producción actual. |
| https://github.com/cloudflare/ai-utils | Apache-2.0 en su archivo LICENSE | 203 | Utilidades de function calling para Workers AI; referencia útil, pero la integración inicial no necesita agregar el paquete. |

### Por qué no añadir los seis frameworks

Cada framework añade dependencias, actualizaciones de seguridad, superficie de ejecución, telemetría, estados y posibles costes de observabilidad. NODALTRA ya posee Hono, autorización multi-tenant, Postgres/Hyperdrive, rate limiting y las APIs de Agro y Red Económica. Por lo tanto, la prioridad es reutilizar estas capacidades y no duplicar una capa de backend.

Se considerará LangGraph.js cuando haya flujos de varios pasos con checkpoints y reanudación. Cloudflare Agents será adecuado cuando exista necesidad real de estado durable por productor o proceso; no debe añadirse solo para llamar a un LLM.

## 3. Capacidades actuales del agente

Archivo ejecutable: \`apps/nodaltra-api/src/field-agent.mjs\`.

Herramientas de la primera entrega:

| Herramienta | Qué puede hacer | Qué no puede hacer |
|---|---|---|
| \`get_agro_economic_reference\` | Leer indicadores INEGI, SIAP y cotizaciones SNIIM disponibles para el estado autorizado. | Inventar precio en origen o cotización del productor. |
| \`get_livestock_reference\` | Leer producción pecuaria, periodos y referencias disponibles. | Hacer diagnóstico veterinario o garantizar rendimiento. |
| \`get_my_field_requests\` | Consultar las solicitudes propias del usuario en la sucursal activa. | Consultar solicitudes de otras personas. |
| `get_public_buyer_demand` | Consulta la vista `nodaltra_agro_public_demand` con solicitudes públicas y anonimizadas de compra por estado, producto y categoría. | Ver identidad/contacto del comprador, enviar ofertas o comprometer volumen. |
| \`suggest_field_flow\` | Recomendar abrir uno de los cuatro formularios guiados. | Crear, enviar o confirmar una solicitud por sí mismo. |

El agente no recibe SQL ni herramientas de publicación, órdenes, pagos, contratos, contratación de transportistas o envío externo de comunicaciones.
El rol `producer` recibe `agro.public_demand.read` exclusivamente para esa proyección; no recibe `b2b.read` / `b2b.manage` ni permisos para publicar ofertas, crear pedidos o aceptar reservas.

### Seguridad de cada llamada

1. Se valida la sesión Supabase y el scope activo.
2. Se comprueba `field.intake.submit` para asistencia; las consultas de Agro requieren `agro.reference.read` o `operations.read`, y la consulta de demanda pública requiere `agro.public_demand.read`.
3. La lista de herramientas se reduce según permisos del usuario y se vuelve a validar en el servidor antes de cada ejecución.
4. Cada consulta de datos vuelve a pasar por \`authorizeScope\` y una transacción Postgres.
5. El historial conversacional se mantiene solo en la memoria de la interfaz y en la solicitud; no se persiste como chat en PostgreSQL.
6. Se limita el cuerpo, el historial, el número de rondas, las llamadas a herramientas, el tamaño de los argumentos y el tamaño de cada resultado.
7. Se aplica un rate limit independiente de 10 solicitudes por minuto y por IP a \`POST /api/agents/assist\`, además del control general de mutaciones.
8. Si AI falta, falla, responde fuera del contrato o agota la cuota, se usa \`fallbackFieldAssistant\` sin inferencia.
9. El agente no es fuente de verdad: las observaciones oficiales son devueltas por APIs deterministas y conservan el corte y la unidad.

La cuota de inferencia sigue siendo compartida por la cuenta de Cloudflare. El rate limit por IP limita abuso, pero no convierte el cupo diario en una cuota individual. Antes de abrir registro público se debe añadir cuota diaria por usuario/tenant y alertas de consumo.

## 4. Agentes especialistas: orden de desarrollo

La primera entrega es un asistente único con herramientas limitadas. No debe describirse todavía como una red completa de agentes autónomos.

| Especialista futuro | Fuente de verdad | Primeras herramientas permitidas | Aprobación humana |
|---|---|---|---|
| Agro / Pecuario | SIAP, INEGI, SIACON, lotes y trazabilidad propia | Consultar, comparar periodos, explicar unidades, pedir datos faltantes | Toda recomendación agronómica o veterinaria que exceda referencias descriptivas |
| Comercial | Listados B2B, productos, demanda, calidad y reglas de oferta | Preparar ficha, buscar coincidencias internas, comparar presentaciones | Publicar producto, precio, aceptar oferta, pedido o contrato |
| Logística | Rutas, capacidad, origen/destino, tiempos y costes de referencia | Preparar solicitud, consultar operadores/capacidades cuando existan | Elegir transportista, cotizar formalmente, reservar o despachar |
| Pérdidas / riesgo | Eventos de merma, incidencias, clima e historial trazable | Detectar faltantes y pedir evidencia contextual | Declarar pérdida, ajustar inventario, generar reclamación |
| Coordinador de servicio | Solicitudes, permisos, bandejas y SLA | Resumir, asignar categoría, preparar respuesta | Cambiar estado, comprometer fecha, cerrar incidencia |

Se pueden compartir modelo y runtime entre especialistas; su separación inicial debe estar en prompt, tool allowlist y contrato de salida. No crear agentes que se llamen entre sí libremente.

## 5. Seguimiento de Acompaña

Migración 035: \`nodaltra_field_intake_events\`.

- El registro inicial del productor no se modifica.
- Las transiciones válidas son \`received → reviewed → contacted → completed\`.
- Cada cambio añade un evento nuevo con autor, fecha y mensaje visible opcional.
- Una política RLS limita inserción a \`team.manage\` en el tenant/sucursal activos.
- El creador y los gerentes autorizados pueden leer el historial.
- El runtime solo tiene SELECT/INSERT; no UPDATE/DELETE.
- El productor ve su estado efectivo y el último mensaje en \`/campo\`.
- La gerencia puede avanzar un solo estado a la vez en la bandeja y dejar un mensaje.

El historial es append-only; el estado efectivo se calcula como el último evento válido. Ninguna transición confirma una venta, un comprador o un servicio de transporte.

## 6. Presupuesto y modos de operación

- **Modo gratis inicial:** Workers AI dentro del cupo diario gratuito de la cuenta.
- **Modo determinista:** se activa si no existe el binding, hay error del proveedor o se agota el cupo.
- **Modo local futuro:** Ollama en una máquina administrada por NODALTRA, si el coste de hardware y operación es menor que el de inferencia en nube.
- **Modo proveedor alternativo futuro:** adaptador OpenAI-compatible o gateway cuando haya ingresos y requisitos de disponibilidad.

Límites iniciales de la implementación:
- máximo 8 mensajes de historial, 1,200 caracteres por mensaje;
- máximo 550 tokens de salida;
- hasta 3 llamadas de herramientas por conversación y hasta 2 en una ronda;
- argumentos limitados a 2 KB y resultados a 9 KB;
- rate limit dedicado 10/minuto/IP.

No prometer “IA ilimitada gratuita”. Medir Neurons, tasa de fallback, latencia, errores, tokens/contexto y finalización de tareas antes de aumentar límites.

## 7. Pruebas de aceptación

- El módulo pasa pruebas de mensajes inválidos, roles de mensaje, fallback, llamadas permitidas/no permitidas y límite de herramientas.
- La ruta de asistencia usa el rate limiter dedicado antes de autenticación.
- Un productor no puede consultar herramientas que no estén en su allowlist.
- El productor solo puede ver sus solicitudes e historial.
- Un usuario con \`team.manage\` solo puede ver solicitudes de su tenant/sucursal.
- El productor no puede insertar eventos de estado.
- Ningún usuario puede modificar ni borrar un evento.
- El agente solo sugiere abrir un flujo; el consentimiento y envío permanecen en la UI determinista.

## 8. Qué no se ha hecho

- No se instaló una plataforma de agentes adicional.
- No se habilitó un proveedor de pago.
- No se desplegó Worker ni se aplicó migración en producción.
- No se hizo una prueba de carga de inferencia ni una evaluación con productores reales.
- No hay agentes que publiquen ofertas, acepten contratos o reserven transporte.

El PR #91 permanece como borrador hasta completar los checks de CI y la validación manual de usabilidad, privacidad y acceso.
