# SEC-PLANE — Security & Privacy Architecture

## 1. Objetivo de seguridad

Proteger confidencialidad, integridad y disponibilidad de los datos de cada contribuyente y organización, y proteger la plataforma contra acceso no autorizado, abuso interno, compromiso de proveedores, errores de aislamiento, exposición por IA, pérdida de información y alteración de registros.

**Modelo de amenaza:** asumir que el perímetro puede ser atravesado; no confiar por defecto en usuario, servicio, archivo, evento, integración, operador interno ni modelo de IA. Cada acceso debe autenticarse, autorizarse, limitarse, registrarse y poder revocarse.

## 2. Datos y límites de confianza

### Zonas de confianza

1. **T0 — Cliente no confiable:** navegador, móvil, PWA, dispositivo personal, proveedor o empleado. Los datos enviados se consideran no confiables.
2. **T1 — Edge/API:** WAF, rate limiting, validación de sesión, bot controls, API gateway. No debe contener secretos de bases de datos expuestos al cliente.
3. **T2 — Backend confiable:** servicios Workers, workflows y funciones de negocio. Autorizan cada acción y establecen el contexto de tenant a partir de identidad validada.
4. **T3 — Datos:** PostgreSQL, R2, índices de búsqueda, logs y backups. Acceso limitado a servicios explícitos.
5. **T4 — Administración privilegiada:** migraciones, operaciones de soporte, llaves, producción y acceso de emergencia. Cuentas separadas, MFA resistente a phishing, JIT y evidencia reforzada.
6. **T5 — Proveedores externos:** SAT, bancos, IMSS, INFONAVIT, ERP/POS, OCR, LLM, correo y mensajería. Cada integración es una frontera no confiable y tiene contrato, scope, secretos y monitoreo propios.

### Principios

- Denegar por defecto; permitir por política explícita.
- Menor privilegio y mínimo dato necesario.
- Separar identidad, membresía, rol, entidad legal y autorización de la operación.
- La identidad de tenant nunca se acepta desde un campo libre del body sin contrastarla con claims y membership validados.
- Los identificadores opacos no sustituyen la autorización por objeto y propiedad.
- No permitir acceso directo desde clientes a PostgreSQL, storage o proveedores de IA.
- Desarrollar, probar y operar con separación de ambientes y credenciales.

## 3. Identidad, autorización y administración privilegiada

### Identidad

- OIDC/OAuth 2.1 con proveedor de identidad soportado; sesiones cortas y rotación de refresh tokens.
- MFA obligatorio para personal interno, administradores, soporte, DBA, operadores de despliegue y aprobadores de pagos/declaraciones.
- Preferir passkeys/WebAuthn o MFA resistente a phishing para privilegios; evitar SMS como único factor privilegiado.
- Step-up authentication antes de exportaciones masivas, cambio de beneficiario bancario, liberación de pago, cambios de permisos, uso de llaves y aprobación fiscal.
- Deshabilitar cuentas y sesiones al salir una persona; recertificar accesos periódicamente.
- No cuentas compartidas; identidades de servicio separadas por workflow y ambiente.

### Autorización

Implementar RBAC + ABAC:

- RBAC: rol y conjunto de permisos.
- ABAC: organización, entidad legal, sucursal, expediente, relación con el participante, sensibilidad, estado de operación, monto, jurisdicción, propósito y vigencia.
- Control a nivel de objeto y campo: que un usuario pueda ver una factura no implica que pueda ver cuenta bancaria, nómina o datos fiscales completos.
- Separación de funciones entre solicitante, preparador, aprobador y liberador cuando la política de riesgo lo requiera.
- Acceso de soporte: ticket, motivo, cliente/tenant, alcance, expiración, aprobación del cliente cuando proceda, grabación o registro de sesión y revisión posterior.
- Break-glass: acceso temporal, alertado, justificado, con segundo aprobador y revisión independiente. No debe existir acceso permanente invisible.

## 4. Aislamiento multiempresa

El aislamiento se implementa en capas, no solamente mediante un filtro en la interfaz:

1. `organization_id` y, donde aplique, `legal_entity_id` obligatorios en datos operativos.
2. Foreign keys compuestas que vinculen datos relacionados dentro de la misma organización.
3. PostgreSQL RLS habilitado y `FORCE ROW LEVEL SECURITY` para tablas con alcance de tenant.
4. Roles runtime sin `SUPERUSER`, sin `BYPASSRLS`, sin propiedad de tablas y sin permisos DDL.
5. Contexto de tenant establecido dentro de una transacción con `SET LOCAL`/`set_config(..., true)` únicamente después de validar sesión, membership y entidad.
6. Ninguna operación de API usa el `organization_id` del request como única prueba de pertenencia.
7. Storage, caches, colas, índices vectoriales, reportes, exportaciones, webhooks y backups se particionan o filtran por tenant de forma verificable.
8. Las funciones `SECURITY DEFINER`, jobs globales y procesos de backup requieren revisión particular porque pueden atravesar la frontera RLS.
9. Probar acceso cruzado con identidades runtime reales; no ejecutar pruebas solamente como owner/superuser.

**Advertencia técnica de PostgreSQL:** superusuarios y roles `BYPASSRLS` siempre omiten RLS; el owner normalmente también lo omite salvo `FORCE ROW LEVEL SECURITY`. La RLS no sustituye grants, autorización de negocio ni controles de `TRUNCATE`/backup. La matriz de excepciones globales debe ser explícita y revisada.

## 4.1. Niveles de aislamiento por tipo de cliente

- **Shared multi-tenant (default):** PostgreSQL compartido con RLS/FORCE RLS, composite FKs, autorización por objeto/campo, namespaces por tenant y pruebas negativas. Sólo para clientes que acepten este modelo y donde el perfil de riesgo lo permita.
- **Enhanced tenant isolation:** llaves de sobre separadas por tenant/dominio, buckets/prefixes controlados, límites de soporte más estrictos, segmentación de índices y políticas dedicadas.
- **Dedicated environment:** base de datos/entorno dedicado y, cuando sea necesario, despliegue dedicado para clientes enterprise o públicos con requerimientos de aislamiento, residencia, contratación o control operativo específicos.

La selección de nivel se basa en clasificación de datos, análisis de impacto, contrato, jurisdicción, apetito de riesgo y capacidad operacional. No vender “dedicated” o “customer-managed keys” hasta que la infraestructura elegida lo implemente y se haya probado.

## 5. Clasificación y protección de datos

Clasificación inicial:

- PUBLIC: contenido público aprobado.
- INTERNAL: datos operativos internos no sensibles.
- CONFIDENTIAL: información comercial, facturas, estados financieros, contratos.
- RESTRICTED: credenciales, llaves, datos bancarios, fiscales, patrimoniales, nómina, expedientes de personal, documentación de identificación y datos personales de alto impacto.
- SPECIAL_CATEGORY: datos sensibles (por ejemplo salud) que no deben entrar al producto contable general salvo caso de uso autorizado, base jurídica y controles adicionales.

Cada campo/documento debe tener clasificación, propósito, owner, origen, base jurídica/consentimiento cuando aplique, retención, destinatarios y reglas de exportación.

### Cifrado

- TLS 1.2 como mínimo para conexiones externas; TLS 1.3 preferido donde sea compatible.
- Cifrado en reposo para bases, backups y objetos. R2 documenta cifrado automático AES-256 gestionado por Cloudflare; esto no debe interpretarse como aislamiento criptográfico por cliente ni como BYOK.
- Para datos RESTRICTED, usar cifrado de sobre a nivel de aplicación: DEK por tenant o dominio de datos, envuelta por KEK en un KMS; separación por ambiente; rotación; revocación; acceso auditado; recuperación de llaves probada.
- No guardar llaves, contraseñas, e.firma ni tokens bancarios en la base de datos ordinaria, logs, navegador o repositorio. Referenciar un vault/KMS.
- Redactar datos de logs, trazas, errores, analytics y telemetría. No registrar payloads completos, tokens, RFC/CLABE íntegros ni documentos.
- Prever exportación y borrado criptográfico cuando sea legalmente posible, respetando conservación legal y legal holds.

## 6. Documentos, fotografía y archivos

- Allowlist de formatos y validación por contenido real (magic bytes), no sólo extensión/MIME declarados.
- Límite de tamaño, páginas, compresión, profundidad ZIP y consumo de CPU/memoria.
- Antivirus/sandbox y cuarentena antes de OCR o extracción.
- Desactivar ejecución, macros y contenido activo.
- PDF/Office/imagen se procesan en aislamiento; la extracción no ejecuta instrucciones contenidas en el documento.
- Archivos originales inmutables; cada transformación genera versión y hash.
- URLs firmadas de storage de vida corta, limitadas a objeto, operación y propósito; validar tenant antes de emitirlas.
- El OCR y el LLM reciben sólo el documento/fragmento mínimo necesario, con redacción cuando sea viable.

## 7. IA y proveedores de modelos

- Inventario de modelos, versiones, prompts, herramientas, regiones, retención, subencargados y finalidades.
- Prohibir usar datos del cliente para entrenamiento del proveedor salvo autorización expresa, contrato y base jurídica.
- No enviar datos RESTRICTED a un modelo externo si no existen garantías contractuales/técnicas aprobadas; alternativa: redactar, aislar o procesamiento controlado.
- Aislar documentos y mensajes como contenido no confiable: prompt injection no puede cambiar instrucciones, permisos ni rutas de herramientas.
- Ningún LLM recibe credenciales bancarias/e.firma, SQL general, herramientas de exportación irrestricta ni permisos de posting.
- Separación de vector stores/índices por tenant; filtro server-side obligatorio y pruebas de aislamiento.
- Registrar modelo, versión, prompt template, herramientas, hashes de entradas relevantes, salida estructurada y decisión posterior, evitando conservar más contenido personal del necesario.
- Evaluar exfiltración, prompt injection, data leakage, memorization, drift y degradación de proveedor.

## 8. Seguridad del desarrollo y cadena de suministro

En cada pull request y build:

- SAST, secret scanning, SCA/dependency vulnerability scan, IaC scanning, container/image scanning cuando aplique.
- SBOM por release; dependencias y runtimes fijados; no desplegar `latest` sin proceso de actualización.
- Build reproducible o trazable, artefactos firmados y deployment approval.
- Revisión obligatoria de cambios en auth, RLS, permisos, cálculo, posting, tax, payroll, key management y logging.
- Threat model por funcionalidad de alto riesgo y revisión de abuse cases.
- DAST/API testing en staging.
- Penetration test independiente antes de disponibilidad general y después de cambios materiales de arquitectura/seguridad; periodicidad mínima anual como política propuesta.
- Remediación priorizada por explotación, exposición, criticidad del activo y contexto; vulnerabilidad crítica explotable bloquea release o activa mitigación/aislamiento inmediato.

## 9. Monitoreo, auditoría y alertas

Eventos obligatorios: login/failed login, MFA changes, role/membership changes, cross-tenant denied access, exports, bulk reads, document access, signed URL issuance, support sessions, key access/rotation, configuration changes, rule activation, model changes, posting, payment release, tax submission, backup/restore, failed control, incident and break-glass.

Cada evento contiene actor/service, tenant/entity, action, object reference, decision, timestamp UTC, trace/correlation ID, policy/version y outcome. No debe contener secretos o documentos completos.

- Log central append-only, con copia resistente a manipulación en cuenta/proyecto separado.
- Alertas por acceso anómalo, volumen inusual, extracción masiva, múltiples tenants, elevación de privilegios y desactivación de controles.
- Sincronización temporal y retención definida por política y obligaciones.
- Revisión periódica de alertas, permisos y excepciones.

## 10. Privacidad y obligaciones contractuales

Antes de activar un cliente:

- Determinar por finalidad quién es responsable y quién encargado.
- Aviso de privacidad y finalidades; minimización y proporcionalidad.
- Contrato de tratamiento con instrucciones, confidencialidad, medidas de seguridad, notificación de vulneraciones, subencargados, transferencias, ayuda para derechos de titulares, retorno/borrado y auditoría.
- Registro de actividades de tratamiento, inventario de datos/sistemas, análisis de riesgos y brecha, plan de trabajo, monitoreo y capacitación.
- Procedimiento para derechos ARCO y solicitudes de bloqueo/cancelación, con revisión de deberes de conservación.
- Registro de transferencias/remisiones y proveedores/subprocesadores.
- Para sujetos obligados, aplicar el régimen de la LGPDPPSO y contratos públicos correspondientes.

## 11. No prometer seguridad absoluta

NODALTRA no debe decir “imposible de hackear”, “100% seguro” o “cero riesgo”. Debe comunicar controles concretos, alcance, fecha de última evaluación, limitaciones y evidencia disponible. La seguridad es gestión continua de riesgo, no una afirmación absoluta.
