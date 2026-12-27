# NODALTRA — Frontend interactivo y observabilidad de flujos

Fecha de diseño: 27 de diciembre de 2026.

## Objetivo

Ofrecer una interfaz de operación oscura/editorial, legible y claramente interactiva, con un mapa de procesos que explique qué ocurrió con los datos y qué condición determinó cada rama. El diagrama es una proyección de telemetría real; no es el motor que ejecuta las operaciones.

## Repositorios y dependencias incorporadas

| Proyecto | Integración | Licencia | Uso |
|---|---|---|---|
| [xyflow/xyflow](https://github.com/xyflow/xyflow) — `@xyflow/react@13.1.0` | Dependencia de producción | MIT | Lienzo con zoom, desplazamiento, nodos personalizados, selección, controles y minimapa. |
| [dagrejs/dagre](https://github.com/dagrejs/dagre) — `@dagrejs/dagre@3.1.5` | Dependencia de producción | MIT | Distribución automática de grafos dirigidos. |
| [shadcn-ui/ui](https://github.com/shadcn-ui/ui) | Referencia de diseño, no runtime instalado | MIT | Criterios de componentes accesibles y composables. No se introduce Tailwind ni otro sistema de estilos en esta primera integración. |

React y React DOM son dependencias internas de la isla visual. React Flow se importa mediante `import()` cuando se abre la sección Flujos; no se carga en la primera vista de la aplicación. La aplicación principal sigue utilizando su shell y API actuales.

## Decisiones de arquitectura

- No reescribir la aplicación principal en React ni reemplazar el portal independiente de Accountant.
- Mantener Vite y Cloudflare Workers; los datos se consultan en el mismo origen con la función autenticada que ya usa el cliente.
- La sección Flujos usa una isla React de carga diferida, montada dentro de `apps/nodaltra-api`.
- Dagre ordena el diagrama de izquierda a derecha. React Flow muestra nodos, conexiones, controles, zoom, minimapa y selección.
- Los nodos no son editables ni ejecutan acciones de negocio. El visor es de solo lectura.
- El modo simulación cambia únicamente los estados dibujados en el navegador y declara expresamente que no escribe en PostgreSQL.

## Fuente de verdad y seguridad

El endpoint `GET /api/ops/flow-events`:

1. exige una sesión válida mediante `requireUser`;
2. exige `operations.read` sobre la organización y sucursal seleccionadas mediante `withAuthorizedScope`;
3. hereda el aislamiento de PostgreSQL RLS para `nodaltra_domain_events`, `nodaltra_outbox` y `nodaltra_consumer_inbox`;
4. usa la vista `mine` por defecto, filtrando `actor_id` en servidor por el usuario autenticado;
5. solo permite la vista `location` dentro del mismo ámbito de sucursal autorizado;
6. valida límite (1–100) y filtro de tipo de evento;
7. devuelve metadatos mínimos: tipo de evento, tipo de agregado, versión, fecha, estado de entrega, intentos, fecha de publicación/bloqueo y número de acuses.

No expone `actor_id`, `aggregate_id`, `request_id`, `payload`, documentos, RFC, correo, credenciales, enlaces de almacenamiento ni mensajes de error internos.

## Cómo se interpreta el flujo

- **Comando aceptado:** existe una operación de dominio que llegó al ledger. Este feed no incluye comandos rechazados que no generaron evento.
- **Ledger:** `nodaltra_domain_events` es append-only y conserva versión de agregado.
- **Outbox:** el evento se genera en la misma transacción que el cambio de dominio.
- **Condición de entrega:** `published_at` indica publicado; `locked_until` posterior a la hora actual indica que un worker mantiene un lease activo; `available_at` futuro después de intentos indica reintento programado; `dead_lettered_at` indica bloqueo final; sin esos marcadores, el evento permanece pendiente. Un evento sin fila Outbox se presenta como no observado, no como error supuesto.
- **Consumer Inbox:** un acuse se considera presente solo cuando existe una fila asociada en `nodaltra_consumer_inbox`. La ausencia de acuse no se interpreta automáticamente como pérdida.

Los estados de rama se calculan en el servidor desde columnas persistidas y se representan en nodos conectados. El visor se actualiza al entrar y cada 15 segundos mientras está visible.

## Alcance actual

La integración visual refleja los eventos del command ledger central ya existente. No declara conectadas todas las verticales. Agro/Pecuario, Red Económica, Economic Acquisition y Accountant necesitan instrumentar sus etapas internas con el mismo contrato de observabilidad para mostrar la ruta completa desde la entrada hasta su salida. La interfaz deja este límite explícito y no fabrica nodos ni telemetría.

La vertical de restaurantes no se reactiva ni se añade a la navegación comercial.

## Criterios de calidad de interacción

- Botones y controles usan estados activo, deshabilitado y foco visibles.
- Navegación por teclado en controles y nodos; foco con contorno de alto contraste.
- Área táctil ampliada en móvil y disposición adaptable.
- Los estados no dependen solo del color: cada nodo muestra etiqueta textual.
- Mensajes de error usan `role=alert`; controles incluyen etiquetas accesibles.
- Respeta `prefers-reduced-motion`.
- Las acciones de inspección y simulación son de solo lectura.
- Los metadatos expuestos se limitan a los del contrato del endpoint y el acceso está acotado por usuario, organización y sucursal.

## Verificación requerida

El workflow `.github/workflows/nodaltra-cloudflare-api.yml` ya instala dependencias de `apps/nodaltra-api`, corre `npm test`, compila el Worker y verifica el presupuesto de assets. Los nuevos tests cubren los estados de entrega y la reducción del DTO. Antes de activar el flujo en producción se debe comprobar:

- CI verde en el PR;
- build del Worker dentro del presupuesto de assets;
- consulta autenticada con vista `mine` y vista `location`;
- usuario sin `operations.read` rechazado;
- cambio de organización/sucursal sin eventos residuales de la vista anterior;
- prueba de aislamiento entre dos organizaciones/sucursales;
- comprobación visual desktop/móvil y teclado.

La integración no despliega ni cambia secretos, dominios, configuración de Supabase o recursos Cloudflare.
