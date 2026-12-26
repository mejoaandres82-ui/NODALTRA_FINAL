# Regulatory & Policy Governance — Contrato de reglas de NODALTRA

**Estado:** marco de gobierno técnico y operativo v1.0-draft. Requiere revisión fiscal, contable, laboral, jurídica y de licencias antes de activar reglas productivas.

## 1. Objetivo

Cada cálculo, clasificación, obligación, control o decisión que dependa de una norma debe ejecutarse mediante una regla versionada, con fuente trazable, jurisdicción, alcance, vigencia, lógica determinista, pruebas, aprobación y firma de release.

NODALTRA no debe convertir automáticamente un texto encontrado por un modelo en una regla de producción.

## 2. Registro de fuentes

Campos mínimos: `authority_source_id`, autoridad/emisor, título, tipo de fuente, jurisdicción, URL canónica, artículo/sección, fecha de publicación, fecha de recuperación, hash SHA-256, fecha de vigencia, fin de vigencia, estado oficial (publicada, anticipada, proyecto, derogada), estado de verificación, condición de licencia, revisor y notas.

Tipos de fuente: Constitución/tratado, ley, reglamento, resolución administrativa general, norma técnica, estándar contable licenciado, guía oficial, política interna, contrato y criterio aprobado.

La plataforma almacena metadatos, referencias y extractos permitidos. Para obras licenciadas —por ejemplo, el texto profesional íntegro de NIF 2026 publicado por CINIF mediante acceso de pago— debe respetarse la licencia; no se copiará o redistribuirá el texto íntegro sin derecho.

## 3. Fuentes iniciales para México

| Dominio | Fuente | Uso en NODALTRA | Precaución |
|---|---|---|---|
| Fiscal federal | CFF, DOF/Diputados | Contabilidad fiscal, CFDI, conservación, facultades y procedimientos | La versión legislativa consultada muestra última reforma DOF 14-11-2025; verificar cambios posteriores antes de liberar reglas. |
| CFDI | SAT, Anexo 20 y guías | Estructura, catálogos, comprobantes y validaciones | Versionar por tipo CFDI, complemento y vigencia. |
| Fiscal federal | RMF 2026 y modificaciones SAT/DOF | Reglas generales, fichas, plazos y procedimientos | Diferenciar regla publicada en DOF de versión anticipada; una anticipada no se activa como obligación vigente por sí sola. |
| Contabilidad privada | NIF 2026, CINIF | Reconocimiento, valuación, presentación y revelación | Texto completo sujeto a licencia CINIF; guardar referencia/licencia y tests propios. |
| Contabilidad pública | LGCG | Armonización y contabilidad gubernamental | Perfil público separado de privado. |
| Contabilidad pública | CONAC, Manual y normatividad vigente | Plan de cuentas, instructivos, momentos y reportes | Versionar cada capítulo/acuerdo por publicación y vigencia. |
| Nómina | LFT, LSS, INFONAVIT, disposiciones IMSS | Prestaciones, bases, cuotas y procesos patronales | Parámetros, UMA, salarios y versiones oficiales por fecha. |
| Privacidad privada | LFPDPPP 2025 | Tratamiento de datos por particulares | Finalidad, proporcionalidad, aviso, derechos y controles. |
| Privacidad pública | LGPDPPSO y normativa aplicable | Datos en entes públicos | Perfil de responsable/sujeto obligado diferenciado. |
| Estatal/local | Leyes y reglas de la entidad | Impuestos locales, retenciones y trámites | Jurisdicción y fecha local explícitas. |

## 4. Perfil de aplicabilidad

No se puede activar una regla por `country=MX` solamente. Debe evaluar, según corresponda:

- Tipo de persona y entidad legal.
- Régimen fiscal.
- Actividad económica.
- Tipo de comprobante/operación.
- Moneda y jurisdicción.
- Estado/municipio.
- Fecha del hecho económico, fecha de emisión, fecha de pago y periodo.
- Base contable elegida (NIF/IFRS/otra autorizada).
- Perfil privado o ente público.
- Condiciones contractuales y políticas internas compatibles.

Si la aplicabilidad no puede determinarse con evidencia suficiente, la regla devuelve `REVIEW`, no un resultado supuesto.

## 5. Contrato de regla ejecutable

```yaml
rule_key: MX.FED.TAX.CFDI.EXAMPLE
version: 1.0.0
jurisdiction: MX-FEDERAL
domain: tax
source:
  authority_source_id: UUID
  source_type: official_rule
  source_url: https://www.dof.gob.mx/
  locator: exact_article_rule_paragraph
  content_hash_sha256: "..."
  publication_status: officially_published
  verification_status: verified
  license_status: public
validity:
  effective_from: YYYY-MM-DD
  effective_to: null
applicability:
  entity_profiles: []
  tax_regimes: []
  event_types: []
  jurisdictions: []
inputs:
  schema_ref: schemas/input.schema.json
  required_evidence: []
preconditions: []
logic:
  engine: deterministic_dsl
  expression: {}
outputs:
  schema_ref: schemas/output.schema.json
rounding:
  precision: explicit
  mode: source_supported
exceptions:
  on_unknown: REVIEW
  on_missing_source: BLOCK
  on_out_of_scope: NOT_APPLICABLE
tests:
  positive: []
  negative: []
  boundary: []
  effective_date: []
  regression: []
approvals:
  domain_reviewer: null
  legal_tax_reviewer: null
  engineering_reviewer: null
  release_approver: null
lifecycle: draft
```

## 6. Ciclo de vida de una regla

`detected → source_verified → mapped → draft → domain_review → legal_tax_review → engineering_review → tests_passed → approved → signed → scheduled → active → superseded/retired`.

Las etapas pueden ejecutarse en paralelo únicamente cuando la matriz de autoridad lo permita, pero ninguna debe omitirse. La IA puede detectar y redactar; no puede aprobar, firmar ni activar.

## 7. Requisitos de pruebas

Cada regla debe contar con:

- Caso positivo.
- Caso negativo.
- Límites y redondeos.
- Fechas anterior, igual y posterior a vigencia.
- Perfil incluido y excluido.
- Datos faltantes y datos contradictorios.
- Regresión contra resultados aprobados.
- Reproducibilidad con snapshot de entrada.

No se activa una regla si cualquier prueba crítica falla. Toda actualización exige diff de resultados y evaluación de operaciones históricas potencialmente afectadas.

## 8. Precedencia y conflictos

La plataforma no debe codificar una jerarquía jurídica simplista. Debe conservar tipo, autoridad, jurisdicción, publicación, vigencia y alcance de cada fuente. Si dos fuentes se contradicen, hay laguna, transitorio ambiguo o una regla interna parece contradecir una obligación externa, el motor marca `LEGAL_REVIEW` y bloquea la aplicación automática. Una política interna puede imponer controles adicionales compatibles, pero no puede reducir una obligación legal.

## 9. Parámetros que nunca deben hardcodearse

Tasas, tarifas, UMA, salario mínimo, umbrales, fechas límite, porcentajes, vidas útiles, redondeos, catálogos, códigos de producto/servicio, límites de autorización y calendarios. Deben vivir en parámetros versionados con fuente, vigencia, pruebas y aprobación.

## 10. Seguridad y licencia

- No guardar contraseñas SAT, certificados e.firma ni llaves privadas en prompts, formularios generales o R2 sin cifrado especializado y necesidad aprobada.
- Secretos en vault, acceso temporal y just-in-time; auditar cada uso.
- Licencias de normas profesionales administradas por entidad, usuarios autorizados y tipo de uso.
- No enviar documentación fiscal, laboral o bancaria a proveedores de IA sin contrato, minimización, región/retención y autorización compatibles.

## 11. Fuentes oficiales consultadas al 16-12-2026

- SAT — Normatividad RMF 2026: https://www.sat.gob.mx/minisitio/NormatividadRMFyRGCE/normatividad_rmf_rgce2026.html
- SAT — Consulta y recuperación de CFDI: https://wwwmat.sat.gob.mx/consultas/42968/consulta-y-recuperacion-de-comprobantes-%28nuevo%29
- CFF — Cámara de Diputados: https://www.diputados.gob.mx/LeyesBiblio/pdf/CFF.pdf
- CINIF — NIF 2026: https://cinif.org.mx/normatividad_NIF2026.php
- CONAC — Normatividad vigente: https://www.conac.gob.mx/es/CONAC/Normatividad_Vigente
- IMSS — SUA: https://www.imss.gob.mx/patrones/sua/
- LFPDPPP — texto vigente, nueva ley DOF 20-03-2025: https://www.ordenjuridico.gob.mx/Documentos/Federal/html/wo125102.html

**Nota crítica:** los resultados normativos deben volver a verificarse contra la publicación oficial y su vigencia exacta al implementar cada regla. El portal SAT consultado el 16-12-2026 mostraba versiones anticipadas de modificaciones posteriores a las modificaciones publicadas; las versiones anticipadas no se deben confundir con texto ya publicado y vigente en DOF.


## Actualización continua del ecosistema — M27

La gobernanza de reglas se alimenta del módulo M27. La observación automatizada no equivale a autoridad jurídica ni a activación: se conservan fuente primaria, autoridad, hash, estado (anticipada/publicada/vigente/derogada), fecha de publicación y vigencia separadas, alcance, licencias, pruebas, aprobaciones y firma de release. Los textos licenciados solo se usan conforme a licencia. Los parámetros de UMA, INPC, salarios mínimos, recargos y tasas deben tener unidad, territorio/ocupación, periodo, fuente y vigencia explícitos.
