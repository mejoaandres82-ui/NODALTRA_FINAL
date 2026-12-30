# @nodaltra/producer-evidence

Contratos puros para validar dos colecciones diferentes:

1. **Producer Signal:** reporte privado recibido de un productor, trabajador u otro participante.
2. **Evidence Item:** fuente pública o de investigación que respalda, limita o contradice una afirmación sobre el sector.

## Garantías del paquete

- Contrato v1 estricto: campos desconocidos se rechazan.
- No incluye nombre, teléfono, correo, domicilio ni coordenadas del denunciante.
- La geografía de captura es estado y municipio; ubicaciones de seguridad precisas están fuera de este contrato.
- Guardar el reporte requiere consentimiento explícito.
- Contacto, análisis anónimo y consideración para un resumen anónimo son consentimientos independientes. El correo de contacto se almacena en una columna separada y solo cuando la persona autoriza el contacto.
- El modo de almacenamiento actual es `tenant_only` o `restricted`; no se almacena un reporte individual como `anonymized_aggregate`.
- Los incidentes identificados como seguridad se fuerzan a `restricted` en el normalizador y en PostgreSQL.
- Reportes sensibles para seguridad exigen privacidad \`restricted\`.
- El estado \`reported\` no se eleva automáticamente a \`corroborated\`.
- La fecha del acontecimiento se separa de la fecha de publicación.
- Las fuentes periodísticas, documentos y datasets públicos requieren URL y fecha de publicación.
- Los extractos literales se limitan a 25 palabras por fuente.
- El impacto económico/físico puede omitirse; no se obliga a inventar una estimación.

## Uso

~~~js
import {
  normalizeProducerSignal,
  normalizeEvidenceItem
} from "@nodaltra/producer-evidence";

const signal = normalizeProducerSignal(inputFromFieldPortal);
const evidence = normalizeEvidenceItem(curatedResearchRecord);
~~~

Los normalizadores devuelven objetos normalizados y lanzan \`ProducerEvidenceError\` con \`code\` estable cuando el contrato falla.

## Límite explícito

Este paquete contiene solo los contratos puros. En la rama de integración Agro, el API incorpora persistencia privada mediante `/api/field/signals`, consulta propia en `/api/field/my-signals` y eventos de seguimiento en `/api/field/signals/:signalId/events`; la migración 043 define RLS y append-only. La publicación de resúmenes anónimos, la ingesta de fuentes externas y la promoción de señales a Problem Cases siguen sin automatizarse.

No usar el paquete para publicar reportes privados en el marketplace ni para compartir información del productor con compradores. La aplicación debe aplicar autorización por tenant, ubicación, finalidad y consentimiento antes de persistir o proyectar cualquier dato.
