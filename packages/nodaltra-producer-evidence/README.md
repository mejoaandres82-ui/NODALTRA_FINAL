# @nodaltra/producer-evidence

Contratos puros para validar dos colecciones diferentes:

1. **Producer Signal:** reporte privado recibido de un productor, trabajador u otro participante.
2. **Evidence Item:** fuente pública o de investigación que respalda, limita o contradice una afirmación sobre el sector.

## Garantías del paquete

- Contrato v1 estricto: campos desconocidos se rechazan.
- No incluye nombre, teléfono, correo, domicilio ni coordenadas del denunciante.
- La geografía de captura es estado y municipio; ubicaciones de seguridad precisas están fuera de este contrato.
- Guardar el reporte requiere consentimiento explícito.
- Contacto, análisis anónimo y publicación anónima son consentimientos independientes.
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

Este paquete no crea tablas, endpoints, ingesta de prensa, vínculos a casos ni permisos de base de datos. La persistencia y API deben implementarse después de reconciliar el PR #91 de Acompaña con la secuencia actual de migraciones de main y de revisar la compatibilidad con el Problem Resolution Core del PR #111.

No usar el paquete para publicar reportes privados en el marketplace ni para compartir información del productor con compradores. La aplicación debe aplicar autorización por tenant, ubicación, finalidad y consentimiento antes de persistir o proyectar cualquier dato.
