# NODALTRA

**Plataforma operativa e inteligencia económica para organizaciones productivas y despachos profesionales.**

Este repositorio concentra el núcleo técnico de NODALTRA y los dominios Agro/Pecuario, Red Económica, Economic Acquisition y Accountant. Se conserva cada producto con límites claros, contratos explícitos y estado operativo verificable.

## Dominios del producto

| Dominio | Código | Estado real |
|---|---|---|
| Agro y pecuario | apps/nodaltra-api/src/agro-economic-intelligence.mjs, agro-livestock-intelligence.mjs, agro-network.mjs; packages/nodaltra-postgres-command-ledger | API, modelos de inteligencia, ingesta de datos oficiales, migraciones y pruebas ya existentes. Requiere cerrar validación operativa, calidad de datos y despliegue controlado. |
| Red Económica | apps/nodaltra-api/src/economic-network.mjs; migraciones económicas del ledger | Base de red transaccional B2B, catálogo, proveedores, pedidos y flujos económicos. No es el mismo producto que el CRM de adquisición. |
| Economic Acquisition OS | products/economic-acquisition-os | Snapshot completo importado: descubrimiento, screening, CRM, conectores Places/Gemini y canal autorizado de Instagram. Requiere credenciales y configuración de proveedores para operación en vivo. |
| Accountant OS | products/accountant-os | Snapshot completo importado: API, portal, onboarding por invitación, referencias documentales administradas por cliente, alertas internas, contratos, especificación v4, migraciones y pruebas. Es una foundation técnica, no un sistema contable completo listo para producción. |
| Plataforma y arquitectura | apps/nodaltra-api, packages/nodaltra-postgres-command-ledger, packages/nodaltra-sync-protocol, docs/NODALTRA_* | Runtime, contratos, persistencia, seguridad, sincronización, backups, arquitectura, rendimiento y plan de ejecución. |

## Oferta comercial inicial

La primera oferta vendible es **NODALTRA Agro Intelligence**: diagnóstico e implementación de inteligencia operativa y económica durante 30 días, con un precio de prueba de MXN $9,900 por unidad productiva. El seguimiento mensual se propone en MXN $4,900 por unidad. El alcance, aceptación, exclusiones y precios piloto están definidos en [docs/COMMERCIAL_OFFER_FIRST_CLIENT.md](docs/COMMERCIAL_OFFER_FIRST_CLIENT.md). Son hipótesis comerciales que deben validarse con contratos, no tarifas de mercado demostradas.

## Demo comercial (Agro Intelligence)

La demo estática de presentación se sirve en `/demo.html` desde el Worker cuando se publique un Preview. Incluye escenarios locales de producción, merma, inventario proyectado, contribución bruta y matching con perfiles de compradores ficticios.

**La demo no usa datos reales, no llama a la API, no escribe en PostgreSQL y no publica ofertas.** Las referencias oficiales de SIAP/INEGI/SNIIM se consultan por separado desde la plataforma autenticada, mediante rutas con permiso `operations.read`.

El Preview de Cloudflare es manual y aislado; no promueve una versión a producción. Consulta [el prompt maestro, los límites y los criterios de liberación](docs/NODALTRA_COMMERCIAL_DEMO_BRIEF.md).


## Arquitectura y estado consolidado

- [Mapa de consolidación, límites de dominio y estado real](docs/NODALTRA_REPOSITORY_CONSOLIDATION.md)
- [Manifiesto de importación, commits de origen y hashes](docs/IMPORT_MANIFEST.json)
- [Arquitectura empresarial](docs/NODALTRA_ENTERPRISE_ARCHITECTURE_BLUEPRINT.md)
- [Análisis de brechas de ejecución](docs/NODALTRA_EXECUTION_GAP_ANALYSIS.md)
- [Inteligencia económica agropecuaria oficial](docs/NODALTRA_AGRO_OFFICIAL_ECONOMIC_INTELLIGENCE.md)
- [Inteligencia pecuaria](docs/NODALTRA_AGRO_LIVESTOCK_INTELLIGENCE.md)
- [Canal de datos agropecuarios](docs/NODALTRA_AGRO_LIVESTOCK_DATA_PIPELINE.md)
- [Red económica B2B](docs/NODALTRA_ECONOMIC_NETWORK.md)
- [NODALTRA Acompaña: experiencia guiada para productores](docs/NODALTRA_ACOMPANA_SPEC.md)
- [Arquitectura de agentes y permisos](docs/NODALTRA_AGENT_ARCHITECTURE.md)
- [Problem Resolution Core](docs/NODALTRA_PROBLEM_RESOLUTION_CORE.md)
- [Modelo de voz del productor y evidencia](docs/NODALTRA_PRODUCER_VOICE_EVIDENCE_MODEL.md)
- [Contratos Producer Evidence](packages/nodaltra-producer-evidence/README.md)
- [Modelo de dominio NODALTRA Agro OS](docs/NODALTRA_AGRO_OS_DOMAIN_MODEL.md)
- [Flujos operativos Agro OS](docs/NODALTRA_AGRO_OS_WORKFLOWS.md)
- [Arquitectura de producto Agro OS](docs/NODALTRA_AGRO_OS_PRODUCT_ARCHITECTURE.md)
- [Arquitectura técnica Agro OS](docs/NODALTRA_AGRO_OS_TECHNICAL_ARCHITECTURE.md)
- [Modelo de voz del productor y evidencia](docs/NODALTRA_PRODUCER_VOICE_EVIDENCE_MODEL.md)
- [Contratos Producer Evidence](packages/nodaltra-producer-evidence/README.md)

## Accountant: límites de confianza y datos

Accountant conserva el modelo sin almacenamiento obligatorio: los documentos permanecen en el proveedor del cliente y el sistema guarda referencias/metadatos con aislamiento y permisos. R2 está fuera del alcance activo. La integración Agro → Accountant recibe eventos idempotentes en estado de borrador; no crea asientos ni tratamiento fiscal automático. No cargar información real hasta completar las puertas de identidad, base dedicada, privacidad, permisos, recuperación y release indicadas en products/accountant-os.

## Validación

El workflow raíz [.github/workflows/nodaltra-imported-products.yml](.github/workflows/nodaltra-imported-products.yml) activa pruebas de Economic Acquisition, typecheck/pruebas de la API Accountant, build/typecheck del portal, validación de especificaciones y pruebas PostgreSQL 17. Los despliegues siguen siendo manuales y separados de los checks de CI.

Comandos principales:
- Economic Acquisition: instalar dependencias y ejecutar npm test desde products/economic-acquisition-os.
- Accountant API: instalar dependencias, npm run typecheck y npm test desde products/accountant-os/apps/api.
- Accountant Portal: instalar dependencias, npm run typecheck y npm run build desde products/accountant-os/apps/portal.
- Accountant PostgreSQL: consultar el job accountant-postgres del workflow raíz para migraciones y pruebas aisladas.

## NODALTRA Agro Operations

La plataforma Agro digitaliza unidades productivas, ciclos, lotes, mermas, control de calidad, trazabilidad, operación pecuaria, oferta/demanda B2B, reservas y despachos. El runtime autenticado expone la red bajo `/api/agro/network`, con control de tenant/sucursal, permisos RBAC, RLS/FORCE RLS y reservas transaccionales vinculadas al ciclo B2B existente.

Documentación operativa:
- [Workspace Agro UX: módulos y mapa de conexiones](docs/NODALTRA_AGRO_WORKSPACE_UX.md)
- [Arquitectura de plataforma Agro](docs/NODALTRA_AGRO_PLATFORM_ARCHITECTURE.md)
- [Red de productores, compradores y cadena de suministro](docs/NODALTRA_AGRO_PRODUCER_BUYER_NETWORK.md)

La integración Agro/B2B en `main` agrega las migraciones 036–039 después de las migraciones 001–035. La siguiente integración en revisión encadena Problem Resolution Core (040), Acompaña (041–042) y Producer Voice/Evidence (043), con captura privada, consentimiento explícito y eventos append-only. **Ninguna de las migraciones 036–043 se declara aplicada a una base activa ni desplegada en el Worker**; el release requiere CI verde, staging aislado, pruebas con dos tenants, backup/restore verificado y autorización independiente. La vertical Restaurant OS permanece bloqueada.

## Alcance excluido

La vertical de restaurantes/Restaurant OS permanece fuera del alcance activo de NODALTRA y no debe desplegarse, demostrarse ni incluirse en propuestas comerciales. Los artefactos históricos de Koffein se conservan por compatibilidad y trazabilidad; el README anterior está archivado en docs/archive/KOFFEIN_README_PRE_NODALTRA_CONSOLIDATION.md.

## Importación y procedencia

Se importaron 23 archivos de Economic Acquisition OS y 114 de Accountant OS. Los 137 hashes de blob coinciden con los repositorios fuente. Las rutas y commits originales están registrados en docs/IMPORT_MANIFEST.json. La importación no crea secretos, bindings, bases de datos, ni despliegues.