# Incident Response, Backup & Recovery

## 1. Objetivo

Detectar, contener, investigar, comunicar y recuperarse de eventos que comprometan datos, disponibilidad, operaciones financieras o integridad del libro mayor.

## 2. Clasificación de incidentes

- **SEV-0 Critical:** exposición/alteración cruzada de datos entre tenants; llave maestra comprometida; pagos no autorizados/duplicados a escala; alteración del ledger/audit trail; pérdida material de datos financieros; exfiltración significativa.
- **SEV-1 High:** compromiso de cuenta privilegiada, datos RESTRICTED expuestos a proveedor no aprobado, control crítico desactivado, error fiscal/contable material en producción, ransomware o indisponibilidad de core.
- **SEV-2 Medium:** exposición limitada contenida, fallo de integración con reconciliación pendiente, degradación parcial sin pérdida de integridad.
- **SEV-3 Low:** anomalía aislada sin impacto confirmado y control compensatorio activo.

La severidad se determina por impacto real/posible, sensibilidad, alcance, facilidad de explotación, consecuencias para titulares, operaciones financieras y obligaciones legales.

## 3. Proceso de respuesta

1. Detectar y abrir ticket/incident ID.
2. Preservar logs, snapshots, evidencias, tiempo UTC y cadena de custodia.
3. Nombrar Incident Commander y responsables de seguridad, datos, legal, contabilidad y cliente.
4. Contener: desactivar credencial/llave, revocar sesión, bloquear exportación, aislar workflow/tenant, pausar posting/pagos, cerrar endpoint o conector afectado.
5. Determinar alcance: tenants, datos, documentos, acciones, periodo, personas, proveedores.
6. Evaluar impacto legal y contractual; decidir notificaciones del responsable a titulares/autoridad conforme aplique.
7. Erradicar causa y remediar.
8. Recuperar con datos verificados; no restaurar datos corruptos o backdoor.
9. Ejecutar reconciliaciones post-incident y revisar operaciones financieras afectadas.
10. Comunicar actualizaciones y cierre.
11. Root cause analysis y acciones correctivas verificadas independientemente.

## 4. Notificación

La LFPDPPP establece notificación inmediata a titulares cuando una vulneración afecte significativamente sus derechos patrimoniales o morales. NODALTRA debe permitir al cliente, según su papel de responsable/encargado, cumplir sus obligaciones. El contrato debe fijar un SLA de aviso al cliente más estricto que el tiempo legal de respuesta que le aplique; **se propone como objetivo interno notificar al cliente en cuanto exista indicio razonable de afectación, con actualizaciones estructuradas, sin esperar al informe forense final**. El plazo contractual exacto debe aprobarse jurídicamente y no se presenta como el plazo legal de los titulares.

## 5. Backups

- PostgreSQL: backups automáticos, PITR cuando el proveedor lo soporte, snapshots y exportes verificados.
- Copia separada de la cuenta/proyecto de producción con credenciales distintas.
- Cifrado en reposo y tránsito; llaves de backup separadas y recuperables.
- Política de inmutabilidad/WORM donde el proveedor lo permita.
- Backups de configuración, reglas versionadas, artefactos y schemas.
- No asumir que tener un backup significa poder restaurar.
- Prueba trimestral de restore completa y pruebas menores más frecuentes.
- Verificar conteos, constraints, RLS, permisos, hashes de documentos, ledger totals y outbox/inbox después de restaurar.

## 6. RPO / RTO

Definir mediante Business Impact Analysis (BIA) por servicio. **Objetivos iniciales de diseño sujetos a prueba y costo**:

- Ledger/operaciones críticas: RPO ≤ 15 minutos; RTO ≤ 4 horas.
- Captura documental/solicitudes: RPO ≤ 1 hora; RTO ≤ 8 horas.
- Analítica no crítica: RPO ≤ 24 horas; RTO ≤ 24 horas.

No anunciar ni contratar estos valores hasta medirlos con simulacros y acordar el alcance. Si el negocio requiere RPO cero, se necesita arquitectura y costo específicos, no una promesa basada en snapshots.

## 7. Recuperación contable

Después de un incidente o restore:

- congelar posting afectado;
- identificar último evento confirmado y último journal commit;
- comparar outbox/inbox y eventos externos;
- revisar idempotency keys;
- reconciliar pagos con bancos y declaraciones con acuses;
- reejecutar cálculos sólo con snapshots y reglas correctas;
- no repetir acciones externas sin confirmar su estado;
- registrar ajustes/reversiones con autorización;
- reabrir módulos sólo después de evidencia de integridad.

## 8. Simulacros

Al menos trimestralmente: restore de tenant, pérdida de proveedor, compromiso de token, error de regla normativa, caída de banco, cola con duplicados, indisponibilidad de región y solicitud ARCO/retención. Resultado y lecciones alimentan el risk register.
