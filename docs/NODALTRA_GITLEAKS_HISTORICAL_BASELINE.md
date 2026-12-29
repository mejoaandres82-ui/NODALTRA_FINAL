# Baseline redactado de Gitleaks — NODALTRA

Fecha de revisión: 29 de diciembre de 2026  
Cobertura: 3,238 commits alcanzables, 42.60 MB del historial Git; escaneo adicional del cambio del PR.

## Resultado

Gitleaks detectó nueve coincidencias en el historial. Se revisaron las líneas en los commits identificados sin exponer sus valores. Las nueve coincidencias quedaron clasificadas como falsos positivos o valores públicos/de prueba, no como credenciales administrativas ni claves privadas utilizables.

| Clase | Archivo histórico | Commit | Clasificación |
|---|---|---|---|
| generic-api-key | \`apps/nodaltra-api/scripts/configure-staging-github-environment.ps1:10\` | \`f2a8b5a15726d7a2b0bdb656b785a5a31541e46b\` | Clave Supabase \`sb_publishable_\` de staging. Clave pública restringida por diseño; no es \`sb_secret_\` ni \`service_role\`. |
| private-key | \`products/accountant-os/apps/api/test/onboarding-workflow.test.ts:53\` | \`01de74d53cdbdc541da98fe41558bffa8628981f\` | Fixture de prueba deliberadamente incompleto, usado para comprobar rechazo de contenido PEM. No contiene una clave privada válida. |
| private-key | \`products/accountant-os/apps/api/test/onboarding-workflow.test.ts:53\` | \`2e9dc06042a8f054b6a04795d4f274db0ef20a22\` | Mismo fixture de prueba incompleto en un commit anterior. |
| generic-api-key | \`apps/nodaltra-agro/test/intelligence.test.mjs:181\` | \`bba649e0531e35fde9567c3e9f70c53c08d426a9\` | ID de idempotencia ficticio de una prueba de cotización. |
| generic-api-key | \`apps/nodaltra-agro/test/intelligence.test.mjs:186\` | \`bba649e0531e35fde9567c3e9f70c53c08d426a9\` | Valor de comparación del mismo ID de idempotencia ficticio. |
| generic-api-key | \`apps/nodaltra-agro/test/intelligence.test.mjs:190\` | \`bba649e0531e35fde9567c3e9f70c53c08d426a9\` | Segundo ID de idempotencia ficticio de otra prueba. |
| generic-api-key | \`apps/nodaltra-agro/test/intelligence.test.mjs:194\` | \`bba649e0531e35fde9567c3e9f70c53c08d426a9\` | Tercer ID de idempotencia ficticio de otra prueba. |
| generic-api-key | \`apps/nodaltra-agro/test/intelligence.test.mjs:195\` | \`e8fc6fa93ad5367d3fad5e7f25b15ddf06a4a4a3\` | ID de idempotencia ficticio de la prueba de unidad no homologada. |
| generic-api-key | \`apps/koffein-storefront/source-assets/koffein-digital-menu.v15.json:1440\` | \`03f4811223a54e3bacbac811be8417a69205ffae\` | URL de imagen de un activo histórico Koffein con parámetros de CDN; no es una llave de API ni una credencial de cuenta. El activo no forma parte del producto NODALTRA activo. |

## Remediación del árbol actual

- El fixture PEM actual en el test de Accountant fue reemplazado por texto inválido no-PEM. El histórico se conserva.
- El workflow de Gitleaks sigue escaneando todos los refs/commits. Las excepciones se limitan a las nueve huellas exactas de arriba.
- No se usó una exclusión por carpeta, regla genérica o ruta completa.
- No se reescribió Git history ni se borraron commits.
- La clave publishable no requiere rotación por sí sola; no otorga los privilegios de una service-role key. No se encontró una clave privada utilizable entre estas nueve coincidencias.

## Alcance y límites

Esta clasificación se refiere únicamente a las nueve coincidencias reportadas por el escaneo de historial realizado el 29 de diciembre de 2026. No es una certificación de que no existan otras credenciales externas, secretos del proveedor, valores en servicios de terceros ni incidentes de acceso. La configuración efectiva de GitHub Secrets, Cloudflare Secrets, Supabase y los logs de runtime debe verificarse en sus respectivas plataformas.
