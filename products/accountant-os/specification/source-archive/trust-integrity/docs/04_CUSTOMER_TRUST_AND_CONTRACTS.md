# Customer Trust, Privacy & Service Contracts

## 1. Lo que debemos poder demostrar a un cliente

No vender “seguridad absoluta”. Entregar evidencia sobre:

- aislamiento y autorización;
- cifrado y gestión de llaves;
- acceso de soporte;
- registro y monitoreo;
- backups y recuperación probados;
- gestión de vulnerabilidades;
- pruebas independientes;
- subprocesadores y transferencias;
- tratamiento de datos y retención;
- controles de integridad contable;
- proceso de incidentes;
- límites y nivel de automatización.

## 2. Contrato de tratamiento de datos (DPA)

El contrato debe identificar por finalidad quién es responsable y quién encargado. La LFPDPPP 2025 exige formalizar la relación responsable-encargado y prevé cláusulas sobre instrucciones, no usar datos para finalidades ajenas, medidas de seguridad, notificación de vulneración y confidencialidad.

Cláusulas a revisar por asesoría jurídica mexicana:

1. Objeto, duración, naturaleza y finalidades del tratamiento.
2. Categorías de titulares y datos tratados.
3. Instrucciones documentadas del cliente.
4. Confidencialidad del personal y obligación posterior a la relación.
5. Medidas técnicas, administrativas y físicas.
6. Lista de subencargados, países/regiones de tratamiento y cambios.
7. Restricción de entrenamiento de modelos con datos del cliente salvo autorización expresa.
8. Notificación de incidentes al cliente/Responsable sin dilación y SLA contractual claro.
9. Asistencia en derechos ARCO, consultas, evaluaciones y requerimientos.
10. Retención, bloqueo, devolución y eliminación conforme a ley y obligaciones fiscales.
11. Registro de transferencias/remisiones.
12. Derecho de auditoría razonable y entrega de evidencias.
13. Continuidad, exportación y terminación.
14. Responsabilidades, límites y cooperación ante reclamación.


## 2.1. Retención contable y derechos de cancelación

La retención no puede definirse con una política global de “borrar a petición”. El artículo 30 del CFF establece, como regla general, un plazo de cinco años para contabilidad y documentación relacionada, con reglas de cómputo y supuestos particulares para actos cuyos efectos fiscales se prolonguen y otros casos legales. Cada tipo documental debe tener una matriz de retención validada por profesional fiscal/jurídico, más `legal_hold`, bloqueo y borrado al finalizar el plazo aplicable. El ejercicio de derechos de cancelación debe evaluarse frente a obligaciones de conservación y demás excepciones legales; no se debe eliminar información sujeta a obligación legal.

## 3. Política de subprocesadores

Registro vivo de proveedor, servicio, categorías de datos, región, finalidad, retención, entrenamiento, cifrado, subprocesadores propios, contrato, evaluación de seguridad, certificaciones/reports revisados, fecha de última evaluación y plan de salida.

Cambios materiales se notifican según el contrato y deben permitir evaluación/objeción razonable. No enviar datos RESTRICTED a proveedor sin revisión y garantías.

## 4. Paquete de confianza para ventas

- Security Overview.
- Privacy Notice y DPA.
- Data Flow Diagram y data inventory relevantes.
- Matriz de roles y segregación.
- Resumen de pruebas independientes, alcance y fecha.
- Resumen de pentest con hallazgos remediados (sin divulgar detalles explotables).
- Política de incidentes.
- SLA y disponibilidad medidos.
- Backup/DR test summary.
- Lista de subprocesadores.
- Evidencia de procesamiento íntegro y controles del ledger.
- Historial de versiones y cambios relevantes.

## 5. SOC y certificaciones: no confundir

- **SOC 2**: informe de examen de un CPA sobre controles contra Trust Services Criteria seleccionados (Security, Availability, Processing Integrity, Confidentiality, Privacy). No es certificación mágica ni demuestra que cada determinación fiscal de cada cliente sea correcta.
- **SOC 1**: considerar si los controles de NODALTRA son relevantes para el control interno sobre información financiera de los clientes usuarios.
- **ISO/IEC 27001**: objetivo para el sistema de gestión de seguridad cuando haya scope, control operativo y auditoría de certificación.
- **ISO/IEC 27701:2025**: objetivo para el sistema de gestión de privacidad.

No utilizar logos, claims de certificación o frases “SOC 2 compliant/certified” antes del reporte de examen/validación formal correspondiente.

## 6. Matriz de claims comerciales

| Claim permitido | Evidencia mínima |
|---|---|
| “Aislamiento multiempresa probado” | Test suite cruzada completa, runtime roles y reporte firmado. |
| “Datos cifrados” | Inventario de flujos, configuración vigente, evidencia de TLS y storage/DB encryption. |
| “Acceso de soporte controlado” | Logs JIT, approvals, expiración y muestra revisada. |
| “Backups recuperables” | Restore test en entorno aislado, RPO/RTO medidos y reportados. |
| “Controles contables automatizados” | Control catalog, tests y ejecución de muestra. |
| “Preparación de cierre verificable” | Reconcilaciones y criterios demostrados en producción/piloto. |
| “Certificado SOC/ISO” | Únicamente tras certificación/attestation formal y scope válido. |

No prometer cero brechas, cero errores, cumplimiento total de toda norma ni precisión universal.
