# NODALTRA Trust & Integrity Hardening — v1.0

**Fecha de corte de investigación:** 17 de diciembre de 2026  
**Relación:** addendum de endurecimiento para `NODALTRA_Accounting_OS_Blueprint_v4` y `NODALTRA_Accounting_OS_PreImplementation_Assurance_v1`.

## Propósito

Este paquete aborda los dos riesgos de confianza prioritarios para NODALTRA:

1. **Confidencialidad, seguridad y privacidad:** impedir que personas, clientes, servicios, integraciones o proveedores accedan o expongan información fuera de su autorización; detectar, responder y recuperar ante incidentes.
2. **Corrección contable y operacional:** impedir que información incompleta, reglas equivocadas, errores de IA, fallos entre módulos o ejecuciones repetidas generen registros, cálculos, pagos o declaraciones incorrectos.

## Decisión de arquitectura

Se incorporan dos planos transversales, no dos aplicaciones aisladas:

- **SEC-PLANE — Security & Privacy:** gobierno, identidad, aislamiento de tenants, clasificación, cifrado, llaves, privacidad, monitoreo, respuesta y recuperación.
- **FIN-ASSURANCE — Financial Integrity & Assurance:** contratos lógicos, invariantes, linaje, motores deterministas, decisiones humanas, pruebas de referencia, reconciliación y evidencia de aseguramiento.

Ambos gobiernan todos los módulos M01–M28, incluyendo Input & Evidence, M27 Continuous Update y M28 Day Zero. No se crea una segunda fuente de verdad ni otro libro mayor.

## Contenido

- `docs/01_SECURITY_PRIVACY_ARCHITECTURE.md` — arquitectura de seguridad y privacidad.
- `docs/02_FINANCIAL_CORRECTNESS_ASSURANCE.md` — arquitectura de exactitud y aseguramiento contable.
- `docs/03_THREAT_MODEL_AND_TRUST_BOUNDARIES.md` — amenazas, límites de confianza y escenarios de abuso.
- `docs/04_CUSTOMER_TRUST_AND_CONTRACTS.md` — acuerdos de tratamiento, subencargados, transparencia y claims comerciales.
- `docs/05_INCIDENT_RESPONSE_BACKUP_AND_RECOVERY.md` — respuesta a incidentes, backups y continuidad.
- `docs/06_RELEASE_GATES_AND_EVIDENCE.md` — criterios bloqueantes de release y producción.
- `docs/07_INTEGRATION_WITH_BLUEPRINT_V4.md` — cómo integrar el addendum sin romper v4.
- `docs/08_TRUST_CONTROL_TOWER_UI_SPEC.md` — interfaz de seguridad, exactitud, recuperación y Trust Center para clientes.
- `catalogs/security_control_catalog.csv` — controles de seguridad.
- `catalogs/threat_model.csv` — catálogo de amenazas.
- `catalogs/financial_invariants.csv` — invariantes de corrección.
- `catalogs/verification_test_catalog.csv` — catálogo de pruebas.
- `catalogs/data_classification_and_retention.csv` — clasificación y política de retención inicial.
- `catalogs/proposed_assurance_schema.csv` — entidades de datos nuevas propuestas.
- `contracts/security-event.schema.json` — contrato de evento de seguridad.
- `contracts/correctness-evidence.schema.json` — contrato de evidencia de corrección.
- `contracts/assurance-claim.schema.json` — contrato de afirmación verificable.
- `contracts/human-approval.schema.json` — contrato de autorización humana.
- `config/security-baseline.yaml` — baseline de configuración.
- `config/automation-risk-policy.yaml` — política de autonomía y decisiones.
- `tests/acceptance_assertions.yaml` — assertions de aceptación.
- `research/source_register.csv` — fuentes de investigación y aplicabilidad.
- `tools/validate_package.py` — validación estática del paquete.

## Estado y limitaciones

Este paquete es una **especificación de diseño y control**, no una certificación, auditoría independiente ni implementación productiva. No se han aplicado migraciones en PostgreSQL ni ejecutado pruebas de penetración, recuperación o E2E contra una aplicación desplegada. Los umbrales propuestos son criterios internos iniciales que deberán ajustarse mediante análisis de impacto, pruebas y aprobación profesional.

## Regla no negociable

Una pantalla verde, un test unitario exitoso o una póliza cuadrada no bastan. Cada afirmación de seguridad o corrección debe estar vinculada a una prueba, evidencia, versión, responsable y alcance. No se permite comercializar afirmaciones que todavía no hayan sido verificadas.
