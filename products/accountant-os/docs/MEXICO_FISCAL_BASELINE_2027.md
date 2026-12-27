# Transición fiscal México 2027 — NODALTRA Accountant OS

**Corte:** 27 de diciembre de 2026.  
**Entrada general de reformas examinadas:** 1 de enero de 2027.  
**Estado:** candidatos informativos y comparadores; sin reglas activas, sin presentación de declaraciones y sin asesoría fiscal automatizada.

## Fuentes primarias

- [DOF — Reforma a la Ley del Impuesto sobre la Renta, publicada el 13-11-2026](https://dof.gob.mx/nota_detalle.php?codigo=5803758&fecha=13/11/2026)
- [DOF — Ley de Ingresos de la Federación 2027, publicada el 13-11-2026](https://dof.gob.mx/nota_detalle.php?codigo=5803757&fecha=13/11/2026)
- [DOF — Aviso del INEGI con UMA 2026, publicado el 09-01-2026](https://dof.gob.mx/nota_detalle.php?codigo=5778072&fecha=09/01/2026)
- [SAT — Índice normativo; al corte 27-12-2026 muestra la RMF 2026 y sus cinco modificaciones, no una ficha RMF 2027](https://www.sat.gob.mx/minisitio/NormatividadRMFyRGCE/)
- [SAT — RMF 2026 base, DOF 2025-12-28 (PDF oficial)](https://www.sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/rmf/RMF_2026-DOF-28122025.pdf)
- [SAT — Índice oficial RMF, RGCE y RFA](https://www.sat.gob.mx/minisitio/NormatividadRMFyRGCE/)

## Cambios que el producto debe modelar

### 1. RESICO persona física: límite anual de $5,000,000

La reforma al artículo 113-E eleva el límite anual general de ingresos de personas físicas elegibles en RESICO a $5 millones y actualiza las tablas de tasas. El perfil debe conservar el régimen SAT real, el ingreso relevante y el historial de cambios. No debe cambiar el régimen por sí solo: una validación de ingresos es solo una señal para revisión profesional.

### 2. Personas físicas del sector primario: exención de ISR hasta $1,000,000 bajo condiciones

El artículo 113-E establece para personas físicas dedicadas exclusivamente a actividades agrícolas, ganaderas, silvícolas o pesqueras una exención hasta $1 millón de ingresos brutos efectivamente cobrados en el ejercicio, sujeto al resto de condiciones del artículo. Cuando se rebasa el límite, el tratamiento RESICO procede desde el periodo legalmente correspondiente.

**Diseño de datos/control:**

- Separar facturación emitida, ingreso devengado e ingreso efectivamente cobrado.
- Registrar el mes en que se exceda el millón; la ley vincula el pago en RESICO con la declaración mensual correspondiente.
- Probar exclusividad del sector primario sobre el 100% de los ingresos que corresponda considerar, no por una etiqueta del negocio.
- Mantener acumulado anual por RFC, fecha de cobro, actividad y tipo de ingreso.
- Identificar exactamente el mes de cruce del umbral y conservar evidencia.
- Pedir decisión profesional para la clasificación, el tratamiento de ingresos mixtos y el periodo de transición.

La función `screenLISR2027AgapesIndividual` solo clasifica el umbral aritmético y no determina ISR ni cambia régimen.

### 3. Empresas grandes y límites de deducciones/pérdidas: artículos 78-A a 78-F

La reforma crea factores y límites para determinadas deducciones y pérdidas de personas morales residentes en México del Título II que tengan ingresos acumulables superiores a $50 millones y determinen utilidad fiscal en términos del artículo 9. El artículo 78-B usa los factores 0.9900 o 0.9667 según la proporción de deducciones respecto de ingresos; el artículo 78-C limita normalmente a 50% las pérdidas fiscales anteriores que pueden disminuirse. Para pagos provisionales de 2027, el transitorio también establece multiplicadores del coeficiente de utilidad de 1.0658 o 2.6162 según el resultado del análisis de la última declaración anual. El artículo 78-E excluye a las personas morales del Título II, Capítulo VIII (AGAPES), así como a coordinados y otros supuestos expresos, de ese capítulo.

**Control necesario:** identificar título y capítulo fiscales efectivos antes de aplicar factores, límites o pérdidas. No basta con que una compañía se describa como agrícola o ganadera. El sistema debe conservar la prueba que sostiene la clasificación AGAPES y su exclusividad. Los factores y transitorios requieren una matriz por tipo de deducción revisada por especialista; esta versión no calcula ese ajuste.

### 4. Opción de IVA al 7% para determinados contribuyentes RESICO

El artículo 25, fracción XVIII de la LIF 2027 permite a personas físicas bajo el Título IV, Capítulo II, Sección IV (RESICO) y personas morales elegibles del Título VII, Capítulo XII optar por un pago mensual definitivo calculado al 7% sobre las contraprestaciones gravadas efectivamente cobradas, sujeto a límites de importación y a otros requisitos. Las personas morales tributantes de Título II, Capítulo VIII (AGAPES) están expresamente fuera de RESICO PM conforme al artículo 206; NODALTRA no debe asumir que son elegibles para esa ruta.

Condiciones relevantes que deben modelarse:

- Elegibilidad real en el capítulo RESICO aplicable y revisión de exclusiones.
- Presentación de aviso dentro de los 30 días siguientes al primer cobro del ejercicio.
- Aplicación por meses calendario completos.
- Irrevocabilidad de la opción durante el ejercicio fiscal.
- Solo puede acreditarse el IVA que haya sido retenido durante el mes; el IVA trasladado o pagado en compras e importaciones no se acredita bajo esta opción.
- El IVA que se cobra al cliente sigue dependiendo de la tasa de la operación conforme a la LIVA. No debe confundirse el porcentaje de pago con la tasa trasladada al comprador.
- Deben vigilarse los límites de importación de bienes tangibles; al rebasarlos, la ley ordena dejar la opción desde el mes inmediato siguiente.
- La diferencia entre el IVA trasladado al cliente conforme a LIVA y el pago mensual al 7% no se considera ingreso para ISR.
- Solo las personas físicas bajo esta opción quedan exentas de llevar contabilidad por las actividades cubiertas; NODALTRA debe conservar de todas formas registros operativos y de costos para trazabilidad y gestión.

La opción no es universal y no equivale a un ahorro automático. Las personas morales del Título II, Capítulo VIII AGAPES no deben presumirse elegibles por la ruta RESICO corporativa del Capítulo XII.

`previewLif2027VatOption` calcula una comparación aritmética solo cuando un profesional confirma elegibilidad, opción, aviso y mes completo. Recibe por separado un papel de trabajo ordinario de IVA ya revisado; muestra el IVA de compras/importaciones no acreditable bajo la opción. No recomienda la elección, no elige, no registra pólizas y no presenta declaraciones.

### 5. Retención ISR para personas morales que venden mediante plataformas digitales

La LIF 2027 establece retención de ISR del **2.5% sin deducción** para ciertas personas morales que obtengan ingresos por enajenación de bienes o prestación de servicios mediante plataformas digitales; si no entregan su RFC a la plataforma, se aplica el **20%** en sustitución. El ISR retenido puede acreditarse contra pagos provisionales o declaración anual.

NODALTRA debe separar:

`importe bruto del cliente → comisión de plataforma → ISR retenido → pago neto al productor/empresa`

El control se aplica únicamente a operaciones y vendedores dentro del supuesto legal. No debe aplicarse a ventas B2B fuera de plataformas ni a cualquier transacción de Agro. Debe conciliarse la constancia de retención con los depósitos y el libro de ingresos.

### 6. UMA 2026 y umbrales de AGAPES

INEGI publicó para UMA 2026:

| Valor | Importe |
|---|---:|
| Diario | $117.31 |
| Mensual | $3,566.22 |
| Anual | $42,794.64 |

Vigente desde el 1 de febrero de 2026. Los umbrales calculados desde la UMA anual 2026 son:

| Múltiplo | Importe anual |
|---|---:|
| 20 UMA | $855,892.80 |
| 200 UMA | $8,558,928.00 |
| 423 UMA | $18,102,132.72 |
| 4,230 UMA | $181,021,327.20 |

La UMA debe guardarse por valor, fuente y fecha de vigencia. El valor 2026 deja de ser el vigente cuando entre en vigor el nuevo valor de UMA 2027; el sistema no debe extrapolar el ajuste ni usar el valor anual 2026 para calcular límites de 2027 sin comprobar la regla aplicable.

### 7. Incentivo Plan México para inversión, capacitación e innovación

La reforma incluye incentivos para proyectos que cumplan condiciones de contribuyente, activos, capacitación/innovación y certificación del comité correspondiente. La aplicación requiere lineamientos y listas de activos elegibles. La ventana se extiende a ejercicios 2027–2030 según el decreto.

NODALTRA lo coloca en una lista de vigilancia normativa; no debe proyectar la deducción inmediata ni recomendar inversión fiscalmente motivada hasta que estén publicados y revisados los lineamientos y se confirme la elegibilidad del activo/proyecto.

## Integración con el desarrollo económico de empresas

Para productores agropecuarios y empresas que comercializan sus productos, una operación debe conservar:

- productor, RFC y entidad jurídica;
- régimen fiscal confirmado y periodo vigente;
- lote de cultivo, crianza o engorda, cosecha/compra, peso/calidad;
- pedido, contrato, comprador, entrega, traslado y recepción;
- CFDI, complementos y cancelaciones;
- cobro efectivo, cuenta bancaria y liquidación de plataforma;
- comisiones, retenciones y pagos netos;
- costo por lote, margen, merma, días de cobro y capital de trabajo.

Esta estructura permite que la empresa vea no solo cuánto facturó, sino cuánto cobró, cuánto retuvo la plataforma, cuánto cuesta producir, qué margen tuvo y qué evidencia puede entregar ante una revisión.

## Calendario de actualizaciones

| Fecha | Acción |
|---|---|
| 01-01-2027 | Aplicar versión de entrada en vigor de LISR y LIF 2027 después de revisión profesional. |
| 31-01-2027 | Vigilar lineamientos del incentivo Plan México; no tratarlo como fecha de declaración del contribuyente. |
| 01-02-2027 | Revisar e incorporar el nuevo valor oficial UMA 2027 cuando INEGI lo publique y entre en vigor. |
| Publicación de RMF 2027 | Ingerir reglas y anexos que desarrollen los procedimientos LISR/LIF 2027; no inferirlos antes de su publicación. |

Al corte 27-12-2026, el índice normativo del SAT consultado lista la RMF 2026 y sus cinco modificaciones; no aparece una ficha RMF 2027 en ese índice. El paquete debe mantenerse atento a la publicación oficial y actualizarse antes de convertir obligaciones procedimentales en tareas.

## Archivo de fuentes originales

La LISR, LIF y valores UMA referenciados en este documento se incluyen en el [flujo de archivo oficial de fuentes](MEXICO_FISCAL_SOURCE_ARCHIVE.md). Los bytes descargados tendrán una ruta content-addressed y SHA-256 verificable; la revisión jurídica y la aprobación profesional siguen siendo separadas.

## Estado técnico

- Catálogo 2027 de seis candidatos más fuentes LISR, LIF e INEGI.
- UMA 2026 y umbrales derivados almacenados en centavos de MXN.
- Endpoint de lectura autenticado: `GET /api/v1/fiscal/mx/2027/transition-pack`.
- Comparador de IVA 7% solo informativo y con confirmación profesional.
- Screening de umbral AGAPES persona física solo informativo.
- Los bytes originales de las tres fuentes 2027/UMA están incluidos en el archivo content-addressed y sus SHA-256 se verifican contra `snapshots.lock.json`. Sigue pendiente la revisión humana del texto, transitorios y aplicación fiscal.
- Ninguna regla se ha creado/aprobado en el catálogo tenant-scoped de migración 0014.
- Las fuentes INEGI se admiten en el motor de citaciones mediante allowlist de host exacto; no se permiten dominios engañosos, puertos, usuarios ni fragmentos.

## Puerta de activación

Antes de hacer operativa una regla: conservar el snapshot oficial ya archivado y su SHA-256, registrar fuente y transitorios, verificar de forma independiente el criterio jurídico, aprobar por un tercer profesional, probar escenarios fiscales y conservar una versión inmutable por ejercicio/jurisdicción/régimen. Un valor faltante queda en `unknown`, no se supone. Ninguna automatización presenta impuestos ni modifica el régimen del contribuyente.

### 8. Buzón Tributario y e.firma para personas físicas RESICO desde el 1 de enero de 2027

La RMF 2026, transitorio Décimo Quinto, dispone que el cumplimiento de las obligaciones de contar con Buzón Tributario habilitado y e.firma a que se refiere el artículo 113-G, fracción II de la LISR y las reglas 3.13.32 y 3.13.33 será aplicable a partir del **1 de enero de 2027**.

Las reglas 3.13.32 y 3.13.33 detallan que:
- Las personas físicas que se inscriban al RFC, reanuden actividades o actualicen actividades y obligaciones para tributar en RESICO deben habilitar el Buzón Tributario dentro de los dos meses siguientes al aviso correspondiente.
- Las personas físicas que opten por tributar en RESICO deben contar con e.firma dentro de los dos meses siguientes al aviso correspondiente.

**Control de NODALTRA:**
- Aplicar este control únicamente a personas físicas que estén efectivamente en RESICO; no generalizarlo a todas las empresas ni a personas morales.
- Guardar el régimen confirmado, el tipo/fecha del aviso RFC, el estado del Buzón, el estado de e.firma, fecha de comprobación, responsable y referencia externa de evidencia.
- Los plazos de dos meses se calculan a partir del evento de aviso que activa la regla, usando meses calendario y no una aproximación de 60 días.
- Para contribuyentes que ya estaban en RESICO antes del 1 de enero de 2027, marcar la obligación como revisión inmediata por la entrada en vigor; no inventar un evento de aviso ni asignar automáticamente una fecha individual de vencimiento. El contador debe validar la aplicación de los transitorios a la situación particular.
- No solicitar ni almacenar contraseña del SAT, archivo privado de e.firma (.key), contraseña de llave privada, CSD ni tokens. NODALTRA solo registra estado de cumplimiento y referencias documentales controladas.

La obligación no debe resolverse automáticamente en nombre del contribuyente. La plataforma puede mostrar pendientes, preparar instrucciones guiadas y conservar prueba de revisión, pero el alta/habilitación y las decisiones de régimen siguen bajo control del contribuyente y del profesional responsable.

### 9. Conflicto de versión: umbral AGAPES individual $900,000 vs. $1,000,000

La regla 3.13.11 de la RMF 2026 todavía contiene el importe de **$900,000** del texto legal anterior. La reforma a la LISR publicada el 13 de noviembre de 2026 modifica el artículo 113-E para 2027 y eleva a **$1,000,000** el umbral de ingresos brutos efectivamente cobrados para las personas físicas que cumplan los requisitos de exclusividad del sector primario.

NODALTRA debe conservar la regla 3.13.11 como texto histórico aplicable al marco 2026 y registrar la divergencia para 2027. No debe copiar el valor de $900,000 a cálculos de 2027 ni actualizarlo silenciosamente: la regla nueva, sus transitorios y la interacción con la RMF 2027 deben ser objeto de validación profesional antes de activar cálculos o generar declaraciones. Para 2027, la candidata de LISR ya usa $1,000,000, pero sigue siendo informativa hasta revisión independiente.

### 10. Estado de RMF 2027 y vigilancia de fuentes

Al corte de esta revisión no se verificó en el índice oficial consultado una RMF 2027 publicada. La plataforma conserva la RMF 2026 base, sus modificaciones y la referencia al índice general del SAT. La revisión semanal puede detectar cambios de bytes o de publicación; cada nueva RMF, versión anticipada y anexo debe archivarse por separado y pasar por revisión legal/fiscal independiente antes de convertirse en regla aprobada.
