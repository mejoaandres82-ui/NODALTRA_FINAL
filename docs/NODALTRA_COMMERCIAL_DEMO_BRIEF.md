# NODALTRA — Prompt maestro y especificación ejecutable de la demo comercial

**Objetivo:** entregar una demo que se pueda presentar a productores, molinos, cooperativas y compradores agroalimentarios sin afirmar que capacidades no liberadas ya operan en producción.

## Prompt maestro

Actúa como un equipo senior compuesto por Product Engineer, UX/UI Designer, Frontend Engineer, QA Engineer y responsable de seguridad de aplicaciones. Trabaja directamente sobre el repositorio \`mejoaandres82-ui/NODALTRA_FINAL\`, inspeccionando primero el estado real de \`main\`, sus contratos, componentes existentes, flujos de CI y límites de despliegue. Construye una demo comercial de NODALTRA Agro Intelligence que pueda entender un productor con poca familiaridad tecnológica y que un comprador profesional pueda evaluar en una presentación.

### Resultado que debes entregar

1. Una página pública de demostración, separada del área autenticada, accesible en \`/demo.html\`.
2. Una experiencia editorial oscura, profesional y rápida, coherente con NODALTRA: fondo profundo, contraste alto, acentos cobre/verde, tipografía legible, jerarquía visual y controles grandes.
3. Un escenario interactivo en el que se pueda seleccionar cultivo, ajustar toneladas, estimar porcentaje de merma e introducir un precio objetivo por tonelada.
4. Indicadores recalculados al modificar las entradas: volumen, disponibilidad, merma y valor potencial. Cada cantidad y valor debe identificarse como estimación de escenario, nunca como resultado operativo o precio de mercado.
5. Un diagrama de flujo que represente productor → disponibilidad → merma/calidad → comprador → preparación de entrega. Las condiciones de cada etapa deben cambiar con las entradas, los nodos deben poder seleccionarse con ratón y teclado, y un inspector debe explicar qué condición produjo el estado.
6. Una comparación con perfiles ficticios de compradores que responda al cultivo y rango de volumen. Ningún comprador ficticio puede presentarse como empresa real, demanda confirmada, cotización o compromiso.
7. Un asistente guiado que explique en lenguaje sencillo qué dato ingresar, dónde y para qué sirve.
8. Una acción de simulación de oferta que muestre el siguiente paso comercial sin publicar ni persistir una oferta real.
9. Pruebas automáticas para límites de entrada, cálculos, umbrales de merma, coincidencias de compradores y condiciones de preparación de entrega.
10. Simulador de inventario con existencia inicial, entrada, reserva/salida, merma y saldo proyectado.
11. Comparación económica con precio objetivo y costo declarado por el visitante; expresar contribución bruta, nunca utilidad neta.
12. Explicar la diferencia entre el entorno sintético y las APIs autenticadas reales de SIAP, INEGI y SNIIM.

### Reglas de arquitectura y confianza

- La página \`/demo.html\` es independiente del login y usa únicamente archivos estáticos del mismo origen.
- La simulación se ejecuta en el navegador. No realiza llamadas \`fetch\`, no llama APIs, no escribe en PostgreSQL, no utiliza \`localStorage\`, no envía formularios y no requiere credenciales.
- La demo se identifica permanentemente como **DEMO · DATOS SIMULADOS**. La explicación de que los datos son ficticios debe estar visible antes de interactuar y junto a los resultados comerciales.
- No mezcles telemetría simulada con \`GET /api/ops/flow-events\`. El explorador autenticado existente conserva su contrato, sus permisos y sus eventos persistidos.
- No expongas IDs internos, nombres, teléfonos, RFC, datos personales, payloads ni secretos.
- No declares predicciones productivas, pronósticos, precios oficiales, compradores conectados, pedidos, rutas, pagos ni entregas reales.
- Los módulos de inventario y margen de la demo son calculadoras locales de escenarios; no son ledger, valoración contable ni utilidad real.
- La plataforma principal dispone de endpoints autenticados de inteligencia económica y pecuaria: `/api/agro/economic-intelligence` y `/api/agro/livestock`. La demo los menciona, pero no los llama ni copia sus resultados.
- No habilites Restaurant OS, cafeterías, pedidos, cocina/KDS ni inventario de ingredientes. Esta demo es exclusivamente Agro/B2B.
- No añadas servicios de pago, proveedores externos, fuentes que requieran credenciales, buckets R2 ni bases de datos nuevas.
- No despliegues Worker, no ejecutes migraciones ni cambies secretos, bindings, dominios o recursos Cloudflare como parte de la demo estática.
- Conserva el runtime, el shell autenticado y el observador de flujos existentes. No reescribas la aplicación.

### Criterios de experiencia

- Todo control debe tener etiqueta visible, foco perceptible y estado seleccionado/deshabilitado entendible.
- Los nodos no dependen solo del color: cada uno muestra un estado textual.
- El flujo se adapta a escritorio, tableta y móvil.
- La lectura y operación básica deben funcionar con teclado y lectores de pantalla.
- Respeta \`prefers-reduced-motion\`.
- Los textos deben ser españoles y evitar jerga innecesaria.
- El valor económico se expresa en MXN y deriva exclusivamente del precio supuesto que introduce el visitante.
- La acción de simulación debe decir expresamente que no publica, envía ni persiste una oferta.

### Criterios de aceptación

- \`GET /demo.html\`, \`/demo.css\`, \`/demo.js\` y \`/demo-model.js\` se sirven como assets estáticos en el mismo origen.
- Abrir la demo no requiere autenticación.
- Cambiar cultivo, volumen, merma o precio recalcula indicadores, estados del diagrama y coincidencias.
- Cambiar existencia inicial, reservas o costo actualiza el saldo de inventario y la contribución bruta proyectada.
- Un inventario negativo se marca para revisión; una contribución negativa indica que el costo declarado supera el precio objetivo.
- Seleccionar un nodo actualiza su explicación.
- Simular una oferta no genera tráfico de red ni modifica datos.
- Restablecer regresa a valores iniciales.
- Las pruebas unitarias y \`node --check\` pasan.
- \`npm run build\` y el control de presupuesto de assets pasan.
- La demo no afecta la ruta autenticada ni el endpoint de observabilidad.
- No hay cambios ni despliegues en producción hasta que un responsable revise el PR y apruebe expresamente la liberación.

## Implementación incluida

La página estática usa \`public/demo.html\`, \`public/demo.css\`, \`public/demo.js\` y \`public/demo-model.js\`. La lógica determinista de escenario vive separada de la presentación para poder probar límites y cálculos en Node. El acceso operativo real permanece en \`/\`; el explorador autenticado de eventos reales se conserva sin mezclarlo con esta simulación.

## Dependencias reales pendientes de integración

- La inteligencia económica y pecuaria real está en los endpoints autenticados `/api/agro/economic-intelligence` y `/api/agro/livestock`, sujetos a sesión, `operations.read` y scope de organización/sucursal.
- La red B2B con lotes, mermas, matching y reservas existe en la rama/PR #83, pero no se debe anunciar como capacidad liberada hasta integrar ese PR, resolver conflictos y pasar CI.
- La experiencia Acompaña y su agente guiado está en la rama/PR #91, sujeta a revisión de permisos, integración y costes/limites de Workers AI.
- El inventario de la demo no sustituye el ledger Agro de lotes/stock de #83.

## Publicación aislada mediante Cloudflare Worker Previews

El repositorio incorpora `.github/workflows/nodaltra-commercial-demo-preview.yml`, una acción manual que:

- solo se puede ejecutar seleccionando `main` y confirmando explícitamente la publicación pública;
- corre pruebas, build y presupuesto de assets antes de publicar;
- usa `cf previews deploy` para crear/actualizar un Worker Preview de `nodaltra-api`;
- configura el Preview con `ASSETS` únicamente: no hereda Hyperdrive, Supabase Auth, publishable key, rate limiters ni cron;
- valida HTTP 200 de `/demo.html` y que la respuesta marque los datos como simulados.

Cloudflare Previews no hereda configuración de producción y sus URLs son públicas por defecto. La demo solo contiene datos sintéticos. No se añade una ruta de producción, no se crea una base de datos ni se despliega una nueva versión al 100% de tráfico.

**Intervención de publicación:** después de revisar y fusionar este PR, abrir GitHub → Actions → `NODALTRA Commercial Demo Preview` → Run workflow, seleccionar `main` y activar `confirm_public_preview`. La URL de Preview y el resultado del smoke test aparecerán en el log de la ejecución.

## Lo que aún requiere validación antes de presentarla como demo publicada

- CI verde en la rama/PR.
- Build del Worker dentro del presupuesto.
- Verificación visual manual en escritorio y móvil.
- Confirmación de que los assets estáticos se sirven desde un preview o staging controlado.
- Revisión del PR y posterior publicación deliberada; esta implementación no actualiza el Worker de producción.