# NODALTRA — Prompt maestro de auditoría integral de seguridad y calidad

## Objetivo
Audita el repositorio completo de NODALTRA como una revisión de seguridad de producto en producción. Busca vulnerabilidades explotables, filtraciones de credenciales, exposición de APIs/datos, fallos de autorización multiempresa, errores de configuración, riesgos de cadena de suministro y discrepancias entre código, CI/CD y producción. No declares que existe un hackeo sin evidencia; distingue vulnerabilidad, exposición confirmada, intento observado y riesgo teórico.

Repositorio: \`mejoaandres82-ui/NODALTRA_FINAL\`  
Rama de revisión: crear una rama nueva desde \`main\`.  
Runtime activo: Cloudflare Workers + Hono + Supabase Auth + PostgreSQL/Hyperdrive.  
Origen de producción conocido: \`https://nodaltra-api.nodaltra-mx.workers.dev\`.

## Límites obligatorios
- No publicar cambios ni ejecutar migraciones contra producción durante la auditoría.
- No imprimir ni copiar a reportes tokens, contraseñas, URI completas, cookies, JWT, claves privadas ni datos personales. Reportar archivo, línea y tipo, nunca el valor.
- Si se confirma un secreto real: documentar el alcance sin revelarlo y preparar revocación/rotación con el proveedor. La rotación requiere autorización del propietario. Borrar el archivo no revoca la credencial.
- No modificar Git history, hacer force-push, purgar artefactos ni cambiar permisos de repositorio sin autorización separada.
- No activar R2, infraestructura de pago, Koffein, Restaurant OS, cocina, menú QR ni módulos restauranteros. Conservar archivos históricos por trazabilidad.
- Mantener separación estricta entre producción y staging.
- No usar datos reales de productores/compradores para pruebas. Usar fixtures sintéticos.
- No cambiar arquitectura, autenticación, RLS, migraciones o APIs por una recomendación visual.

## Fase 1 — Inventario y mapa de exposición
1. Enumerar todos los archivos, aplicaciones, paquetes, servicios, workflows, migraciones, scripts, APIs, bindings y despliegues.
2. Clasificar dominios: NODALTRA Agro/Pecuario, Red Económica B2B, Accountant OS, Economic Acquisition OS, plataforma común y material histórico.
3. Encontrar endpoints HTTP, webhooks, funciones serverless, rutas internas, diagnóstico, health/readiness, rutas públicas y rutas bloqueadas.
4. Comparar \`main\`, ramas de release, workflows, configuración Cloudflare y código realmente desplegado. Registrar commit, version ID y fecha; no confundir CI verde con despliegue.
5. Identificar qué información es pública por el carácter público del repositorio y qué metadatos/ciphertext quedan visibles en artifacts.

## Fase 2 — Secretos, credenciales y datos sensibles
Ejecutar al menos:
- Gitleaks sobre el árbol actual y todo el historial Git disponible.
- TruffleHog sobre historial, ramas y commits accesibles.
- OSV-Scanner y el auditor nativo del gestor de paquetes para CVEs/transitivas.

Buscar claves privadas/certificados, SSH, Cloudflare, GitHub, Supabase, PostgreSQL, AWS/R2, Google, OpenAI/Gemini, Stripe, Meta, OAuth/OIDC, SMTP, age identities y tokens; archivos .env, backups, dumps, artifacts, logs, snapshots, CSV/PDF exportados, fixtures, source maps y documentación; claves publishable/client-side frente a claves privilegiadas/service-role.

El resultado debe distinguir: secreto confirmado, ejemplo/place-holder, variable declarada sin valor y falso positivo. Nunca imprimir los valores detectados.

## Fase 3 — APIs, autenticación y autorización
Para cada endpoint documentar método, autenticación, autorización, scope, rate limit, validación y datos devueltos. Probar con tests aislados:
- IDOR/BOLA al cambiar IDs de tenant, sucursal, ciclo, lote, oferta, demanda, orden, envío, usuario, invitación y dispositivo.
- Escalamiento horizontal/vertical; owner/admin/operator; membresías suspendidas; tenant y sucursal inactivos.
- Acceso entre dos tenants y dos sucursales; comprobar RLS y FORCE RLS.
- Rutas mutables POST/PUT/PATCH/DELETE sin sesión, sin Origin, con Origin ajeno, sin rate limiter y con rate limiter fallido.
- Login, refresh, logout, recuperación, OTP, invitaciones, bootstrap y revocación de sesiones.
- Enumeración de cuentas, fuerza bruta, abuso de recuperación, replay, expiración y CSRF.
- Health/ready/debug, APIs no documentadas y rutas antiguas; confirmar que Restaurant OS sigue bloqueado antes de autenticación y DB.

Nunca ejecutar fuerza bruta ni pruebas destructivas en producción.

## Fase 4 — Aplicación web y entradas
Revisar XSS reflejado/almacenado/DOM, especialmente interpolación hacia \`innerHTML\`, templates HTML y atributos \`data-*\`; SQL injection, consultas dinámicas, filtros, JSON malformado, límites de cuerpo, Unicode y validación; SSRF, path traversal, open redirects, prototype pollution, deserialización, command injection, uploads/downloads y MIME sniffing; CSP, HSTS, CORS, cookies Secure/HttpOnly/SameSite, cache, referrer, framing y permisos; exposición de stack traces, mensajes internos, environment variables, connection strings, logs y traces.
Verificar accesibilidad funcional, navegación por teclado, estados vacíos/error/cargando, responsive y formularios accesibles.

## Fase 5 — PostgreSQL, Supabase y Cloudflare
- Revisar todas las migraciones activas y el orden real de ejecución.
- Validar owner, runtime roles, NOLOGIN, NOSUPERUSER, NOBYPASSRLS, grants mínimos, search_path, funciones SECURITY DEFINER, triggers y políticas RLS.
- Identificar tablas sin tenant key, políticas demasiado amplias, vistas, secuencias y funciones expuestas.
- Verificar que el Worker use publishable key solo para operaciones públicas de Auth; nunca service_role en browser o bundle.
- Revisar Hyperdrive, secrets, bindings, rate limiters, CORS, rutas de despliegue y scopes de Cloudflare API tokens.
- Verificar respaldos cifrados, retención, integridad y restauración aislada; no activar R2.

## Fase 6 — CI/CD y cadena de suministro
- Revisar permisos de workflows, triggers, pull_request_target, workflow_run, artifacts, caches, environments, approvals, OIDC, secrets y concurrency.
- Detectar workflows heredados de Koffein o R2 que puedan actuar sobre NODALTRA. Mantener históricos archivados y fuera de ejecución.
- Revisar actions de terceros, tags mutables, pinning por SHA, scripts descargados por curl/wget, npm install sin lockfile y dependencias vulnerables.
- Ejecutar pruebas, build, typecheck, migraciones sobre PostgreSQL descartable, backup/restore y smoke test en staging.
- Verificar que producción solo se publique desde main tras verificaciones, backup cifrado y aprobación; comprobar que el runtime coincide con el commit aprobado.

## Fase 7 — Funciones y calidad de producto
Verificar flujos de Agro: organizaciones/sucursales, unidades productivas, ciclos, lotes, mermas, calidad, inventario/disponibilidad, pecuario, ofertas/demandas, matching B2B, pedidos, logística, envíos, trazabilidad, inteligencia económica y precios. Verificar aislamiento multiempresa, permisos, idempotencia, estados de flujo y errores recuperables.

Para cada botón, formulario, filtro, gráfico y acción, confirmar que llama al endpoint real, valida resultado, muestra carga/éxito/error y no presenta datos ficticios como reales. Marcar capacidades parciales o sin integración. No inventar endpoints ni datos.

## Herramientas open source recomendadas
- Gitleaks: https://github.com/gitleaks/gitleaks
- TruffleHog: https://github.com/trufflesecurity/trufflehog
- OSV-Scanner: https://github.com/google/osv-scanner
- Semgrep: https://github.com/semgrep/semgrep
- Zizmor (GitHub Actions): https://github.com/zizmorcore/zizmor

Comprobar licencia, mantenimiento, versión, modo de ejecución y falsos positivos antes de integrarlas. No agregar herramientas redundantes si una combinación menor cubre la necesidad.

## Entregables obligatorios
1. Inventario técnico con dominios, archivos y endpoints.
2. Matriz de hallazgos: ID, severidad (Critical/High/Medium/Low/Info), confianza, evidencia exacta, impacto, precondiciones, tenants/datos afectados, estado y dueño.
3. Lista de secretos confirmados/falsos positivos, siempre redactada.
4. Mapa de APIs expuestas y autorizaciones observadas.
5. Riesgos de RLS/SQL/migraciones y resultados de tests entre tenants.
6. Hallazgos de CI/CD, supply chain y workflow secrets.
7. Diferencias entre main y producción: commit/version/deployment.
8. Plan de remediación por archivo, pruebas y criterios de aceptación.
9. Falsos positivos y áreas no verificadas.
10. Evidencia de pruebas ejecutadas, comandos, versiones y resultados.

## Criterios de salida
No declarar “seguro”, “sin fugas”, “sin hackeos” o “listo para producción” solo porque un scanner termina con cero hallazgos. Indicar cobertura, limitaciones y superficies no verificadas. Cada vulnerabilidad corregida debe tener prueba de regresión. No cerrar con hallazgos Critical/High reproducibles o rutas de release que puedan saltarse controles.
