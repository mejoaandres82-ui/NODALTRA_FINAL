# Registro de alcance funcional NODALTRA

## Límites del producto activo

El dominio activo es Agro/Pecuario y Red Económica B2B: productores, compradores, proveedores, aliados, logística y trazabilidad. Restaurant OS, KDS, menú QR y procesos de restaurantes siguen bloqueados. El histórico de otros productos se conserva por procedencia, pero no debe aparecer como funcionalidad disponible ni activar integraciones de restaurantes.

## Funcionalidad que ya existe en el código

| Dominio | Capacidades visibles en código | Evidencia disponible | Estado de validación |
|---|---|---|---|
| Organización y multiempresa | tenants, sucursales, memberships, roles, scopes y permisos | `auth.mjs`, `authorization.mjs`, PostgreSQL ledger, RLS | Pruebas automatizadas existentes; falta repetir piloto operativo con dos tenants reales en staging |
| Productores y unidades | unidades productivas, ciclos y planeación | `agro-network.mjs`, `client.mjs` | API/UI implementadas; validar con datos de productores del piloto |
| Lotes y mermas | alta de lotes, pérdidas, causa raíz y acción correctiva | rutas Agro de lotes y formulario de merma | API/UI implementadas; revisar reglas cuantitativas y permisos en piloto |
| Calidad y trazabilidad | inspecciones, eventos y consulta de historial del lote | rutas de quality-checks y lotes; vista de trazabilidad | API/UI implementadas; falta verificar evidencia documental/operativa en campo |
| Pecuario | hatos, identificación individual, sanidad, alimentación, pesaje, reproducción y movimientos | rutas `/herds`, eventos y animales; formularios Agro | API/UI implementadas; faltan validaciones de catálogos y prueba con productores pecuarios |
| Oferta y demanda B2B | ofertas, demandas, matching, pedido y decisiones | routers Agro/Economic y pantallas de Red B2B | Contratos y pruebas existentes; falta probar negociación real de punta a punta |
| Logística | envíos, fulfilment y estados de entrega ligados a pedido/lote | `economic-network.mjs`, `agro-network.mjs`, formularios de envío y fulfilment | Registro y trazabilidad implementados; no contrata transporte ni valida geolocalización externa |
| Inteligencia económica | indicadores oficiales, cotizaciones, fuente, periodo y presentación | `agro-economic-intelligence.mjs`, SIAP/INEGI/SNIIM | Lectura implementada; actualizar la ingesta/cortes y comprobar datos por estado/municipio antes de decisiones comerciales |
| Flujos de datos | eventos persistidos, etapas, resultados y entrega | `flow-observability.mjs`, React Flow Explorer | Integrado; no sustituye el ledger como autoridad |
| Economic Acquisition | discovery Places transitorio, CRM, screening Gemini, tareas y procesos | `products/economic-acquisition-os` | Funcionalidad foundation; requiere credenciales de proveedor y control de acceso más fuerte antes de despliegue público |
| Accountant OS | portal de documentos/referencias, invitaciones, alertas internas, flujos | `products/accountant-os` | Foundation importada; no es contabilidad completa ni motor fiscal automático listo para producción |

## Correcciones de alcance y seguridad incluidas en esta rama

1. Economic Acquisition ya no permite segmentos restauranteros: el único catálogo activo es productores, compradores, proveedores y aliados.
2. La búsqueda de Places exige un segmento válido y usa productores como valor inicial. Ya no crea discovery runs de restaurantes.
3. Las consultas activas de leads/tareas ocultan filas restauranteras históricas; no se borran los registros históricos.
4. Una migración `002_nodaltra_segment_scope.sql` agrega restricciones `NOT VALID` cuando una base existente necesita conservar registros históricos mientras bloquea nuevos registros fuera de alcance.
5. El `ADMIN_TOKEN` de Economic Acquisition deja de guardarse en `sessionStorage`/localStorage y permanece en memoria de la página. Al recargar se requiere volver a conectar.
6. Los IDs de tareas/leads se escapan en atributos HTML y se codifican en las rutas. Los enlaces de Google Maps solo admiten HTTPS y hosts Google Maps permitidos.
7. El frontend principal recibe un sistema visual coherente sin alterar contratos, permisos ni persistencia.
8. Rate limiting del Worker se hace fail-closed para bindings ausentes; refresh/logout y suspensión de membresías tienen cobertura separada.

## Lo que no se declara terminado

- No se ha probado una operación B2B completa con productor y comprador reales de extremo a extremo.
- No se certifica que todas las fuentes oficiales tengan una ingesta actualizada o cobertura municipal homogénea en cada entidad.
- El módulo de predicción debe validarse con un conjunto de datos etiquetado y backtesting por cultivo/especie; no debe presentarse como pronóstico comercial validado hasta entonces.
- La automatización de adquisición depende de llaves de proveedores y de revisión humana; la actual autenticación por token compartido es de operador único y no sustituye identidad por usuario.
- Accountant requiere cerrar permisos multiempresa, recuperación, protección de documentos y pruebas fiscales/contables antes de tratarlo como producto completo.
- El Worker activo de producción no recibe estos cambios automáticamente. La rama/PR pasa primero por CI; el despliegue exige el flujo manual de backup cifrado y smoke tests.

## Criterio de aceptación del piloto Agro/B2B

- Dos organizaciones independientes y dos sucursales con usuarios/roles distintos.
- El productor registra unidad, ciclo, lote, calidad y merma; los cambios quedan trazados.
- El productor publica oferta; el comprador registra demanda, consulta matching y envía pedido.
- El vendedor acepta/rechaza; el despacho registra envío y fulfilment vinculado al lote reservado.
- Cada tenant solo ve su propia operación y sus permisos; se ejecutan pruebas negativas de IDOR/RLS.
- Los datos económicos muestran fuente, unidad, fecha y geografía; no se confunde precio mayorista con precio en origen.
- No hay endpoints activos ni navegación de Restaurant OS.
- Se confirma restauración desde backup cifrado en una base descartable antes de un release productivo.
