# NODALTRA Agro — contrato de calidad y compatibilidad B2B v1

**Estado:** implementado en rama de trabajo; pendiente de revisión/CI antes de integrar.  
**Persistencia:** reutiliza `nodaltra_agro_demand_requests.quality_requirements` y `nodaltra_agro_quality_checks.results` (JSONB ya existentes). La migración 048 añade una función de lectura de alcance mínimo y una vista pública `security_invoker`; no crea tablas ni agrega columnas.  
**Alcance:** captura UI de requisitos y mediciones, atributos estructurados, validación de unidad/evidencia/fecha, filtro duro de matching y proyección pública segura de estado/mediciones.  
**Importante:** este contrato no constituye una clasificación oficial ni certificación sanitaria, fitosanitaria o comercial.

## 1. Problema corregido

Antes, el comparador evaluaba producto, unidad, moneda, geografía, precio objetivo, cantidad y ventana de entrega, pero ignoraba `quality_requirements`. Un lote podía recibir una puntuación positiva aunque no existiera evidencia de los atributos solicitados por el comprador.

Ahora, cuando la demanda define requisitos de calidad:
- cada atributo se valida contra el catálogo correspondiente a `product_category`;
- la unidad debe coincidir exactamente con la unidad definida por el atributo;
- las mediciones del lote deben pertenecer al último control de calidad aprobado;
- se requiere fecha de observación, método y tipo de evidencia;
- los valores deben satisfacer el operador y umbral solicitados;
- la evidencia vencida, incompleta, no comparable o de nivel insuficiente excluye la oferta del conjunto elegible.

La ausencia de requisitos mantiene la compatibilidad heredada, pero la respuesta se etiqueta `not_requested`; no se presenta como calidad verificada.

## 2. Contrato de demanda

Ejemplo de una demanda de maíz con límite de humedad y materia extraña:

```json
{
  "schemaVersion": 1,
  "attributes": [
    {
      "code": "moisture_pct",
      "operator": "lte",
      "value": 14,
      "unit": "%",
      "evidencePolicy": "lab_or_certificate",
      "maxAgeDays": 30
    },
    {
      "code": "foreign_matter_pct",
      "operator": "lte",
      "value": 2,
      "unit": "%",
      "evidencePolicy": "instrument_or_lab"
    }
  ]
}
```

Operadores disponibles: `lt`, `lte`, `gt`, `gte`, `eq`, `between`.  
La política de evidencia puede ser `any_measurement`, `instrument_or_lab` o `lab_or_certificate`.  
`maxAgeDays` es opcional; cuando se declara, la medición debe estar dentro de ese periodo.

Todos los atributos capturados en la demanda se consideran requisitos duros. La ausencia de un dato nunca se interpreta como cumplimiento.

## 3. Contrato de medición en un control del lote

Ejemplo de resultados de un control:

```json
{
  "schemaVersion": 1,
  "attributes": [
    {
      "code": "moisture_pct",
      "value": 12.4,
      "unit": "%",
      "evidenceType": "laboratory_test",
      "method": "Humedad gravimétrica",
      "evidenceRef": "LAB-2026-018",
      "observedAt": "2026-12-29T09:00:00Z"
    },
    {
      "code": "foreign_matter_pct",
      "value": 1.2,
      "unit": "%",
      "evidenceType": "instrument_measured",
      "method": "Separación y pesaje",
      "observedAt": "2026-12-29T09:10:00Z"
    }
  ]
}
```

Tipos de evidencia: `producer_declared`, `operator_measured`, `instrument_measured`, `laboratory_test`, `certificate`. Las pruebas de laboratorio y certificados requieren una referencia documental. La referencia se conserva como evidencia declarada; el sistema aún no verifica autenticidad externa del laboratorio o certificado.

Los resultados v1 requieren una fecha ISO 8601 y un método por atributo. El control completo debe tener estado `passed` y el lote debe conservar `quality_status=verified`. El endpoint admite registros históricos sin `schemaVersion` para compatibilidad, pero un resultado histórico genérico no satisface requisitos de comprador.

## 4. Catálogo inicial de atributos

El catálogo define identificadores de medición y unidades internas, no grados universales:

| Categoría | Atributos disponibles |
|---|---|
| Cultivos | Humedad, materia extraña, grano defectuoso, peso hectolítrico, diámetro, sólidos solubles °Bx, defecto superficial |
| Ganado / carne viva | Peso vivo, edad en meses, condición corporal 1–5 |
| Leche | Grasa, proteína, células somáticas por mL, temperatura |
| Huevo | Peso por huevo, integridad de cascarón |
| Miel | Humedad, HMF mg/kg, diastasa Schade |
| Acuacultura | Peso vivo, longitud total |
| Procesados | Peso neto, humedad, materia extraña |
| Insumos | Concentración de ingrediente activo, tamaño de partícula |
| Alimento animal | Humedad, proteína cruda, fibra cruda |

Antes de usar un atributo en contratos externos, el equipo de dominio debe especificar el método de muestreo, equipo, precisión, tolerancia, norma o especificación del comprador y condiciones de vigencia por producto. Las definiciones no deben presentarse como límites regulatorios.

## 5. Resultado del motor

La evaluación devuelve:
- `not_requested`: la demanda no pidió especificaciones.
- `compatible`: todos los atributos obligatorios cumplen y su evidencia satisface la política.
- `incompatible`: una medición incumple o el último control informa rechazo.
- `insufficient_evidence`: control no aprobado, medición faltante, método/fecha/evidencia insuficiente o medición vencida.
- `invalid_requirements`: contrato de demanda no válido.

Solo `not_requested` y `compatible` permanecen elegibles. Si se solicitaron atributos, la dimensión de calidad recibe 10 puntos del score. La puntuación se normaliza sobre las dimensiones activas; el peso de calidad no se regala cuando no se solicitó calidad. El endpoint también devuelve exclusiones públicas de calidad con razón, mediciones faltantes e incumplidas; la UI muestra el diagnóstico sin guardar matches falsos ni exponer identidad o IDs del vendedor.

## 6. Límites conocidos de la versión

1. La evaluación utiliza el último control del lote. Un control nuevo aprobado debe contener el conjunto completo de atributos requerido; varias mediciones de controles históricos separados no se combinan automáticamente.
2. La vista pública sólo incluye ofertas publicadas y activas. Comunica estado del último control; devuelve mediciones sólo si el control pasó y el lote está verificado. El backend no lee las tablas privadas de calidad desde el scope del comprador.
3. La función de proyección es SECURITY DEFINER, de solo lectura, con `search_path` fijo y EXECUTE concedido explícitamente; la vista mantiene `security_invoker=true`.
4. La política comprueba la presencia de folios/referencias, no autentica certificados ni consulta laboratorios externos.
5. No existe aún un catálogo normativo por cultivo/variedad/comprador; los umbrales los declara el comprador.
6. La UI v1 captura hasta tres requisitos por demanda y tres mediciones por control; una siguiente versión debe ampliar la captura a especificaciones más extensas y mediciones por atributo con métodos/evidencias independientes.
7. Una observación medida no es una certificación oficial. El sistema debe mostrar responsable, método, fecha y evidencia.
8. La equivalencia entre unidades permanece exacta. No convierte cajas, sacos o toneladas sin una regla comercial validada.

## 7. Pruebas de aceptación

- Requisito de otra categoría: rechazado.
- Unidad distinta: rechazado.
- Código duplicado: rechazado.
- Rango invertido o valor fuera de dominio: rechazado.
- Control genérico aprobado sin atributo: no elegible cuando se exige calidad.
- Evidencia de laboratorio sin folio: rechazado.
- Evidencia de nivel inferior a la política: insuficiente.
- Medición fuera de vigencia: insuficiente.
- Medición fuera del umbral: incompatible.
- Todas las mediciones cumplen: elegible y recibe los puntos de calidad.
- Demanda heredada sin calidad: elegible con estado `not_requested`, sin afirmar verificación.

## 8. Fuentes y límites técnicos

- `apps/nodaltra-api/src/agro-quality.mjs`: catálogo, normalización y evaluación determinista.
- `apps/nodaltra-api/src/agro-network.mjs`: validación de demanda/control y filtro del matching.
- `apps/nodaltra-api/test/agro-quality.test.mjs`: pruebas unitarias de contrato.
- `apps/nodaltra-api/test/agro-network.test.mjs`: regresiones de scoring y elegibilidad.
- `packages/nodaltra-postgres-command-ledger/migrations/027_agro_producer_buyer_network.sql`: columnas JSONB preexistentes.
- `packages/nodaltra-postgres-command-ledger/migrations/048_agro_quality_public_evidence.sql`: proyección pública de calidad y función de alcance mínimo.
- GS1 EPCIS 2.0.1 puede aportar interoperabilidad de eventos de visibilidad; no sustituye una especificación técnica de producto ni una certificación de calidad.
