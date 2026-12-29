# NODALTRA Economic Acquisition OS

Commercial intelligence and acquisition infrastructure for discovering, screening, qualifying and onboarding producers, buyers, suppliers and strategic allies in Querétaro, Mexico.

## Current scope
- Campaign: Querétaro municipality
- Target: 1,000 researched organizations (target only; no seeded or fabricated leads)
- Segments: producers, buyers, suppliers, allies
- Restaurant discovery and CRM records are explicitly excluded from the active NODALTRA scope; any historical restaurant rows remain preserved but hidden from active lead/task APIs.
- Runtime: Node.js 22+, native ESM and HTTP server
- Storage: PostgreSQL
- Providers: Google Places API (New), Gemini API, optional Instagram Graph API Business Discovery
- CRM: first-party organization, screening, campaign and activity records

## Quick start
1. Copy `.env.example` to `.env` and fill credentials.
2. Create a PostgreSQL database and run `npm run db:migrate`.
3. Run `npm install`.
4. Run `npm run dev`.
5. Open http://localhost:3030.

Without credentials, the dashboard and CRM operate in setup mode. Provider calls fail clearly; no mock search results are generated.

## Required configuration
- `DATABASE_URL`: PostgreSQL connection string.
- `ADMIN_TOKEN`: long random secret used by the API.
- `GOOGLE_MAPS_API_KEY`: Google Cloud key with Places API (New) enabled and billing configured.
- `GEMINI_API_KEY`: Google AI Studio / Gemini API key for AI screening.

Optional:
- `GEMINI_MODEL`: defaults to `gemini-2.5-flash`.
- `META_ACCESS_TOKEN`, `META_GRAPH_VERSION`, `INSTAGRAM_BUSINESS_ACCOUNT_ID`: only for authorized Instagram Graph API access to eligible professional accounts. This does not enable arbitrary Instagram scraping.

## Important data policy
Google Maps Platform content is not bulk-exported into the CRM. The Places connector returns transient search results to the operator and only persists exempt Place IDs plus operator-entered/independently verified business facts. Review Google's current Places policies before production use. Instagram collection uses official Meta Graph API only where permissions and account eligibility allow it. No passwords, browser cookies, private messages or scraped personal profiles are collected.

## API
- `GET /api/health`
- `GET /api/config`
- `GET /api/leads`
- `POST /api/discovery/places`
- `POST /api/leads`
- `POST /api/leads/:id/screen`
- `PATCH /api/leads/:id`
- `POST /api/leads/:id/activities`

All API routes except health require `Authorization: Bearer <ADMIN_TOKEN>`. The browser keeps this shared token in page memory only; it is not stored in `localStorage` or `sessionStorage`. Reloading the page requires reconnecting. This shared-token architecture is a restricted single-operator workspace, not multi-user production authentication; do not expose it publicly without an HttpOnly session/identity provider and per-user authorization.

## Development
- `npm test` runs unit tests.
- `npm run db:migrate` applies SQL schema.
- `npm run dev` starts the local server.

## Roadmap
1. Google Places live discovery with quota and field-mask controls.
2. Human verification and first-party CRM records.
3. Gemini structured screening with evidence and confidence.
4. Authorized Instagram Business Discovery connector.
5. Website enrichment, deduplication and matching.
6. Consent-aware demo, affiliation and follow-up workflows.
7. Campaign analytics and controlled expansion beyond Querétaro.


## Trazabilidad de procesos

El feed de procesos persiste etapas de descubrimiento, alta y cualificación de productores, proveedores y aliados; evaluación de IA con revisión humana; y tareas operativas. El segmento de restaurantes no genera etapas en este mapa. Las referencias y los datos de contacto no se incluyen en el feed.

El comando `npm run db:migrate` aplica el esquema y las migraciones idempotentes `001_flow_observability.sql` y `002_nodaltra_segment_scope.sql`. La segunda migración impide nuevos registros restauranteros y mantiene los registros históricos existentes sin borrarlos; el API activo no los devuelve ni permite calificarlos. El endpoint requiere el mismo `ADMIN_TOKEN` que el resto del workspace. No atribuye acciones a una persona: el runtime actual usa una credencial compartida, no identidad multiusuario.
