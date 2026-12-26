# FIN-ASSURANCE — Financial Integrity & Correctness Architecture

## 1. Objetivo

Asegurar que cada operación que llegue a un efecto contable, fiscal, laboral, bancario o presupuestario sea completa, trazable, aplicable, reproducible y autorizada. La arquitectura no debe limitarse a detectar que débitos y créditos cuadran: debe verificar que el hecho económico existió, que la evidencia es suficiente y que el tratamiento corresponde.

## 2. Modelo de verdad y linaje

Separar obligatoriamente:

1. **Raw evidence:** archivo original, fuente externa, hash, fecha, emisor y metadatos.
2. **Extracted data:** valores leídos por parser/OCR/IA, con localización en el documento y método de extracción.
3. **Verified facts:** datos contrastados con XML, catálogo, autoridad o confirmación responsable.
4. **Economic event:** hecho económico y relación con otros eventos.
5. **Operational transaction:** proceso de compra, venta, gasto, cobro, pago, nómina, activo, etc.
6. **Accounting/tax decision:** regla y política aplicable, cálculo, alternativas, riesgos y aprobación.
7. **Posted record:** asiento, submayor o declaración definitiva.
8. **Reconciliation & evidence:** comparación independiente y resultado.

No sobrescribir raw evidence ni verified facts. Una corrección crea nueva versión/evento y conserva la historia.

Cada importe material debe poder recorrer el linaje:
`report cell → ledger balance → journal line → transaction line → economic event → verified fact → source evidence`.

## 3. Motor determinista

- Fórmulas fiscales y contables se implementan en reglas deterministas versionadas, no en texto libre del LLM.
- El LLM puede extraer, clasificar, explicar y proponer; no es fuente de autoridad normativa ni calculadora final.
- Cada cálculo guarda input snapshot, rule-set version, configuration version, software/build version, currency, precision, rounding method, timestamp and trace ID.
- Los importes utilizan decimal exacto/NUMERIC con escala por moneda; prohibido usar floating point binario para importes monetarios.
- Fechas efectivas, periodos, zonas horarias, vigencias, transitorios y jurisdicción se resuelven explícitamente.
- Los cálculos se reproducen con el mismo snapshot y rule package.
- Diferencias entre contabilidad financiera y fiscal se mantienen separadas; no asumir que la póliza define automáticamente la base fiscal.

## 4. Invariantes no negociables

### Ledger

- Total Debe = Total Haber por moneda/base funcional conforme a política.
- Asiento, líneas, outbox y auditoría se escriben atómicamente.
- Periodo abierto, entidad activa, cuenta válida y dimensiones requeridas.
- Una clave de idempotencia y un source event no producen doble efecto económico.
- Asiento contabilizado es inmutable; corrección mediante reversión/ajuste vinculado.
- No se permite posting sin evidencia, reglas y autorizaciones aplicables.

### Subledgers

- AR auxiliar = cuenta de control AR.
- AP auxiliar = cuenta de control AP.
- Inventario auxiliar/valorado = cuenta de control de inventario, según método.
- Activos y depreciación acumulada concilian con el mayor.
- Nómina registrada = corrida aprobada + conceptos contabilizados; conciliación separada contra CFDI, pagos y cuotas.
- Tesorería: banco y ledger se concilian; movimiento no identificado permanece en suspense/excepción, no se fuerza a ingreso/gasto.

### Tax

- Régimen, obligación, jurisdicción, periodo y vigencia son explícitos.
- Cada base, tasa, retención, acreditamiento, ajuste y redondeo referencia regla versionada.
- Declaración preparada, aprobada, enviada, acuse recibido y pagada son estados distintos.
- Timeout de autoridad/banco no equivale a presentación/pago exitoso.
- Presentación final y firma requieren autorización humana cuando corresponda; no se infiere autorización de score de IA.

### Human decisions

- Decisión material/ambigua/alto riesgo se eleva a Decision Workbench.
- El aprobador ve evidencia, datos confirmados/inferidos, regla, cálculo, impacto, alternativas, riesgos y quién preparó.
- No autoaprobación ni auto-revisión por el mismo actor en procesos segregados.
- Override requiere motivo, autoridad, expiración (si aplica), evidencia y revisión posterior.

## 5. Política de autonomía por riesgo

| Tier | Clase | Automatización permitida | Condición |
|---|---|---|---|
| A0 | Captura y preparación reversible | Automatización completa | Sin efectos financieros; validar formato y origen. |
| A1 | Clasificación rutinaria de bajo riesgo | Auto bajo política | Fuente suficiente, regla determinista, clase aprobada, sin excepción, métricas por caso superadas y reversibilidad. |
| A2 | Registro rutinario de bajo riesgo | Auto-post limitado | Mapping aprobado, evidencia completa, umbral de materialidad, invariantes, control posterior y kill switch. |
| B | Ambigüedad o impacto moderado | Asistencia + revisión | Contador/owner valida antes de postear. |
| C | Material, fiscal, bancario, cierre, Day Zero, datos maestros sensibles | Aprobación humana reforzada | Uno o dos aprobadores según matriz; step-up MFA y segregación. |
| D | Acciones prohibidas para IA | Nunca autónomas | Firmar con e.firma, presentar declaración final, liberar transferencia, autoaprobarse, alterar asientos históricos, borrar auditoría, cambiar umbral o permisos. |

**La confianza autodeclarada por el modelo no autoriza una operación.** Las métricas se calibran por campo, tipo de operación, cliente, versión de modelo y coste de error. No existe un umbral universal de confianza.

## 6. Decision Workbench — evidencia mínima

Cada caso de decisión debe contener:

- `decision_case_id`, tenant/entity, operación y módulo.
- Clase de riesgo y materialidad calculada.
- Pregunta concreta que debe resolver el profesional.
- Fuente original y referencias exactas.
- Datos capturados, extraídos, inferidos y confirmados separados.
- Regla y versión, autoridad, vigencia y prueba de aplicabilidad.
- Cálculo reproducible y efecto en contabilidad, impuestos, caja, nómina o presupuesto.
- Alternativas y resultados esperados.
- Riesgos de cada alternativa.
- Recomendación del sistema, razones y limitaciones.
- Autoridad requerida, conflicto de funciones y autenticación reforzada.
- Decisión, justificación, fecha y evidencia del aprobador.

El contador debe poder rechazar, pedir información, modificar una propuesta o aprobar. La interfaz nunca presenta una recomendación como hecho ya confirmado.

## 7. Reconciliación independiente

Cada proceso que produce un resultado financiero relevante debe tener una verificación independiente:

- Factura ↔ orden ↔ recepción ↔ AP.
- Venta/servicio ↔ CFDI ↔ AR ↔ cobro ↔ banco.
- Nómina ↔ incidencias ↔ CFDI nómina ↔ dispersión ↔ cuotas.
- Banco ↔ pagos/cobros ↔ mayor.
- Inventario físico/operativo ↔ movimientos ↔ valuación ↔ mayor.
- Activo ↔ factura/recepción ↔ registro ↔ depreciación ↔ mayor.
- Tax workpaper ↔ CFDI ↔ ledger/subledgers ↔ declaración ↔ acuse/pago.
- Reportes ↔ snapshot de ledger y subledgers reconciliados.

La segunda comprobación no debe reutilizar ciegamente el mismo algoritmo, mismos datos erróneos o misma salida del primer proceso.

## 8. Pruebas de corrección

- Golden/reference cases revisados y firmados por profesionales.
- Differential/parallel run contra software y resultados históricos aprobados.
- Unit tests y boundary tests.
- Property-based tests para invariantes matemáticas y reglas.
- Metamorphic tests para transformaciones que no deberían alterar resultados.
- State-machine tests para transiciones permitidas/prohibidas.
- Mutation testing para comprobar que las pruebas detectan fallos inyectados.
- Concurrency, retry, duplicate delivery y idempotency tests.
- Timezone, leap-year, cutoff, rounding, currency and effective-date tests.
- Regulatory regression por versión de regla.
- AI evaluation: precision, recall, false acceptance/false rejection, abstention, drift, subgroup and adversarial tests.
- E2E greenfield Day Zero, migración/cutover, compra, venta, payroll, tax, close y correction.

## 9. Modo paralelo antes de autonomía

Ninguna clase de operación pasará directamente de diseño a auto-post.

1. Offline: golden datasets y casos adversariales.
2. Shadow: ejecuta sin efecto contable; comparar contra resultado del despacho.
3. Assisted: prepara propuesta; el contador valida cada caso.
4. Limited automation: sólo clase/riesgo aprobados, importe bajo política y evidencia completa.
5. Continuous assurance: muestreo independiente, drift, overrides, reversals y kill switch.

La duración y el tamaño de la muestra deben definirse por riesgo, frecuencia, materialidad y confianza estadística. No declarar precisión alta con una muestra pequeña o seleccionada.

## 10. Fallo seguro

- Regla vencida/desconocida, evidencia crítica ausente, tenant no probado, periodo cerrado o control fallido: bloquear la ruta afectada.
- Falla de IA: degradar a captura estructurada/revisión humana; nunca aumentar permisos.
- Timeout de banco/autoridad: `PENDING_CONFIRMATION`; consultar/reconciliar antes de reintentar.
- Mensaje repetido: mismo resultado, ningún efecto financiero adicional.
- Error después de posting: reversión/ajuste compensatorio; nunca editar en silencio.
- Control crítico fallido: detener posting, abrir incidente, conservar evidencia y evaluar operaciones afectadas.

## 11. Métricas de corrección

Medir por clase de operación y versión:

- Critical false acceptance rate.
- Material misposting rate.
- Duplicate economic effect count.
- Unbalanced journal count.
- Evidence lineage coverage.
- Reconciliation break rate/aging.
- Tax calculation variance versus approved reference.
- Payroll variance versus approved reference.
- AI precision/recall/abstention/override/reversal.
- Human decision overturn rate.
- Defect escape rate by severity.

Los invariantes duros (aislamiento, no duplicación de efecto, atomicidad, no posting no autorizado, no asientos descuadrados) tienen tolerancia cero. Las métricas probabilísticas de IA se fijan por caso de uso y no reemplazan esos invariantes.
