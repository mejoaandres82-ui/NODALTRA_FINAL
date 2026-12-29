# Sistema visual de NODALTRA

## Dirección visual implementada

NODALTRA usa una interfaz de operaciones Agro con lenguaje de tecnología industrial: carbón/verde profundo, señales en verde lima, acentos cobre, jerarquía editorial, paneles de alta densidad, tablas legibles y feedback explícito. La interfaz prioriza lectura de indicadores y acciones operativas, no decoración.

Principios:
- Mantener un mismo shell visual para autenticación, overview, inteligencia económica, red B2B, organización y trazabilidad.
- Diferenciar datos confirmados, pendientes, errores y estados parciales mediante color, etiqueta y texto; el color nunca es la única señal.
- Navegación persistente con búsqueda de módulos, scopes visibles por organización/sucursal y estados vacíos accionables.
- Responsive en escritorio, tablet y teléfono; controles táctiles de al menos 44 px en layouts móviles, foco visible y respeto de prefers-reduced-motion.
- No mostrar cifras inventadas ni presentar la demo estática como información operativa.
- No incorporar librerías por estética si el frontend existente puede resolver la necesidad con menos riesgo y peso.

## Repositorios de GitHub filtrados

Los conteos de estrellas corresponden a la consulta realizada el 29 de diciembre de 2026; son indicadores de adopción, no pruebas de seguridad o calidad del código.

| Repositorio | Adopción observada | Licencia | Decisión para NODALTRA |
|---|---:|---|---|
| [shadcn-ui/ui](https://github.com/shadcn-ui/ui) | 131k+ estrellas | MIT | Referencia para patrones accesibles, composición y consistencia. No se instaló: el cliente operativo principal no es React. |
| [satnaing/shadcn-admin](https://github.com/satnaing/shadcn-admin) | 17k+ estrellas | MIT | Referencia para dashboards Vite, navegación y jerarquía de paneles. No copiar la plantilla completa: requiere una migración de stack que no justifica el rediseño. |
| [xyflow/xyflow](https://github.com/xyflow/xyflow) | 39k+ estrellas | MIT | Reutilizado. NODALTRA ya usa @xyflow/react para explorar eventos, etapas y entrega. Se armonizaron sus estilos con el sistema visual. |
| [motiondivision/motion](https://github.com/motiondivision/motion) | 37k+ estrellas | MIT | Referencia de animación y microinteracciones. No se instaló; CSS transitions y reduced-motion bastan para la primera iteración. |
| [TanStack/table](https://github.com/TanStack/table) | 28k+ estrellas | MIT | Candidato para tablas complejas con sorting, filters, pagination y virtualization cuando exista una pantalla de grilla React de alto volumen. No se añade a la SPA actual. |
| [recharts/recharts](https://github.com/recharts/recharts) | 27k+ estrellas | MIT | Candidato para series temporales y gráficas analíticas React. No se añade mientras las gráficas actuales y el explorador de flujos cumplan el alcance. |
| [radix-ui/primitives](https://github.com/radix-ui/primitives) | 19k+ estrellas | MIT | Referencia de accesibilidad y comportamiento de componentes. Aplazar hasta una migración deliberada de la capa de componentes. |

## Compatibilidad con el frontend real

El cliente operativo se sirve desde apps/nodaltra-api/src/client.mjs con módulos JavaScript y CSS; no está montado sobre un árbol React global. El explorador de flujos es la excepción: usa React 19, @xyflow/react y Dagre a través de un montaje aislado.

Por eso la implementación:
- conserva la navegación y los manejadores de eventos actuales;
- no sustituye endpoints, contratos, permisos, estados o persistencia;
- añade tokens y componentes visuales sobre el CSS existente;
- mantiene el explorador de procesos y ajusta sus colores;
- mejora el CSP para permitir solo los atributos de estilo que React Flow genera dinámicamente, sin habilitar scripts inline;
- evita añadir dependencias, peso de bundle y riesgos de migración en esta entrega.

## Evolución de UX recomendada

1. Mantener la capa visual unificada en esta implementación.
2. Instrumentar y validar todos los flujos reales con dos tenants y usuarios con permisos distintos.
3. Priorizar la migración gradual de tablas complejas a TanStack Table cuando sea necesario sorting/pagination server-side o virtualización.
4. Evaluar una biblioteca de componentes accesibles al extraer formularios/modales a React; mantener los contratos de API y la autorización en el servidor.
5. Medir uso y rendimiento con Lighthouse/Web Vitals en desktop y móvil antes de añadir Motion u otras librerías.
