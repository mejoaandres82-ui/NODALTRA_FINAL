# Paquete fiscal mexicano 2026 — NODALTRA Accountant OS

**Corte documental:** 26 de diciembre de 2026.  
**Estado:** catálogo de candidatos informativos; ninguna regla queda activa para calcular, declarar o modificar obligaciones de una empresa. Los ocho documentos oficiales se archivaron como bytes originales con SHA-256, rutas content-addressed y verificación automática de integridad (captura 2026-12-27 UTC). Esto confirma que los bytes no cambiaron respecto del lock; no sustituye la revisión jurídica independiente ni acredita vigencia para un contribuyente.

## Objetivo

El paquete convierte fuentes oficiales mexicanas en controles y flujos que pueden implementarse en Accountant OS. Su primera cobertura es el sector primario (AGAPES), junto con controles transversales derivados de las reformas al CFF, RMF y especificaciones CFDI.

No reemplaza la lectura del DOF ni la interpretación de un contador público/abogado fiscal. Las reglas de este paquete no se cargan ni se aprueban automáticamente en el motor tenant-scoped de migración 0014.

## Fuentes oficiales localizadas

| Fuente | Publicación | Vigencia / alcance conocido | Qué habilita en el producto |
|---|---:|---|---|
| Índice oficial SAT RMF/RGCE/RFA 2026 | Actualizado al 26-12-2026 | Lista la RMF original y 5 modificaciones de 2026; también modificaciones a anexos y RGCE | Control de versiones y detección de cambios posteriores |
| Quinta modificación RMF 2026 | 17-12-2026 | Vigente desde 18-12-2026 | Calendario SAT, RFC/RESICO por oficina virtual y datos semanales de diésel |
| RFA 2026, Título 1 Sector Primario | DOF 17-02-2026 | En vigor 18-02 al 31-12-2026; las facilidades aplican al ejercicio fiscal completo 2026 | Reglas 1.1 a 1.16 para AGAPES |
| LIF 2026, artículo 20, apartado A | DOF 07-11-2025 | Vigente para ejercicio fiscal 2026 | Acreditamiento y devolución de estímulos por adquisición/importación de diésel/biodiésel; límites, fórmulas y controles de consumo |
| UMA 2025, comunicado INEGI 1/25 | INEGI 09-01-2025; DOF 10-01-2025 | Desde 01-02-2025 | Valor anual $41,273.52 usado para umbrales de la devolución de combustible LIF 2026 con UMA 2025 |
| Reforma CFF | DOF 07-11-2025 | La fecha efectiva debe verificarse por artículo/transitorio | Controles CSD, CFDI, procedimientos de revisión y expediente de autoridad |
| Segunda modificación Anexo 29 RMF 2026 | 06-11-2026 | Confirmar vigencia puntual en el propio instrumento | Versionado de validaciones CFDI, consultas LCO/LRFC/L_CNE y complementos |

Fuentes directas:

- [SAT — Normatividad RMF, RGCE y RFA 2026](https://www.sat.gob.mx/minisitio/NormatividadRMFyRGCE/normatividad_rmf_rgce2026.html)
- [SAT — Quinta modificación RMF 2026 (PDF)](https://www.sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/rmf/5aRM_RMF2026_DOF-17122026.pdf)
- [DOF — Resolución de Facilidades Administrativas 2026](https://dof.gob.mx/nota_detalle.php?codigo=5780249&fecha=17/02/2026)
- [DOF — LIF 2026, artículo 20, estímulos de diésel/biodiésel](https://dof.gob.mx/nota_detalle.php?codigo=5772357&fecha=07/11/2025)
- [INEGI — UMA 2025, comunicado 1/25 (PDF)](https://www.inegi.org.mx/contenidos/saladeprensa/boletines/2025/UMA/UMA2025.pdf)
- [DOF — Reforma al Código Fiscal de la Federación, 07-11-2025](https://www.dof.gob.mx/nota_detalle.php?codigo=5772358&fecha=07/11/2025)
- [SAT — Segunda modificación Anexo 29 RMF 2026 (PDF)](https://www.sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/anexos/SegundaModificacion_Anexo29_DOF-06112026.pdf)

**Importante:** el SAT indica que sus compilaciones sirven para consulta y que para sustentar legalmente actos o resoluciones debe utilizarse la publicación del DOF. El HTML del DOF para RFA también advierte que algunos caracteres u objetos pueden no visualizarse correctamente; la fuente digitalizada oficial debe archivarse y compararse antes de aprobar una regla.

## Cobertura AGAPES: RFA 2026, reglas 1.1–1.16

La API publica dieciséis candidatos de regla. Cada candidato documenta el efecto resumido, los hechos que se deben comprobar, los controles del producto y el límite de automatización.

| Regla | Tema | Control/producto que debe habilitar |
|---|---|---|
| 1.1 | Definición de actividad ganadera | Propiedad de animales, fechas de compra/engorda, duración y primera enajenación |
| 1.2 | Facilidad de comprobación de gastos | Mano de obra eventual, alimentación de ganado y gastos menores; 10% de ingresos propios, máximo anual $800,000; cada gasto menor hasta $5,000; prueba de proporciones del ejercicio anterior; combustible excluido |
| 1.3 | Pagos provisionales semestrales | Evidencia de elección y aviso, calendario coordinado de ISR, retenciones e IVA; no activar elección retroactiva |
| 1.4 | Retención opcional 4% a trabajadores eventuales del campo | Pagos por trabajador/día; límites $882 ZLFN y $630 resto; CFDI de nómina; tarea de aviso individualizado hasta 15-02-2027 cuando corresponda |
| 1.5 | Liquidaciones de distribuidores | Liquidación enlazada a productor, lote, venta, gastos y cobro |
| 1.6 | Facilidades para ciertas personas morales de derecho agrario | Integrantes, ingresos por integrante y agregados medidos en UMA anual; excepción de tope agregado para ejidos/comunidades |
| 1.7 | Personas morales que no operen por cuenta de integrantes | Diferenciar claramente modelo de operación con integrantes vs. propio |
| 1.8 | Excepción de medios de pago para pagos pequeños | Agregar pagos a la misma persona por mes calendario; umbral $5,000; no confundir con exención de CFDI |
| 1.9 | Combustibles | Participación máxima 15% de pagos por medios alternativos y verificación del permiso del proveedor vigente en la fecha del CFDI |
| 1.10 | IVA y liquidaciones por cuenta de integrantes | Submayor por integrante, CFDI de retenciones/información de pagos, Complemento de Liquidación y conciliación global |
| 1.11 | Reducción del 30% para entidades elegibles | Integrantes personas físicas, umbrales de 423 UMA por integrante y 4,230 UMA globales |
| 1.12 | Información de proveedores de IVA | Alinear calendario con opción semestral y tratamiento global cuando aplique |
| 1.13 | Acreditamiento de estímulo de diésel | Actividad primaria exclusiva y artículo 74 LISR; ingresos ISR anuales menores a $60 millones; fórmula LIF 20(A)(II)(2): factor 0.355 sobre valor en aduana o precio CFDI (incluido IVA), excluyendo IEPS art. 2-A; registrar ingreso acumulable cuando se acredita, no duplicar el crédito en pagos provisionales/anual; si cruza $60 millones se pierde desde inicio del ejercicio con complementarias, actualización y recargos. Excluye la ruta de devolución LIF 20(A)(III). |
| 1.14 | Aviso de aplicación del estímulo de diésel | Aplica a LIF 20(A)(I) y 20(A)(II)(2): 15 días después de presentar la primera declaración (provisional, definitiva o anual) en que se aplica por primera vez; conservar acuse de declaración y aviso/ficha 3/LIF. |
| LIF 2026 20(A)(III) | Devolución especial para ciertas personas morales AGAPES | No se mezcla con el acreditamiento RFA 1.13: ingreso del ejercicio previo ≤20 UMA 2025 por integrante, máximo 200 UMA total; topes mensuales $1,495.39 por integrante/$14,947.81 total; solicitudes trimestrales y control mensual de litros. UMA 2025 anual: $41,273.52.
| 1.15 | Relevo de aviso ordinario de integrantes ante RFC | Mantener padrón interno y atender solicitudes expresas de la autoridad; no confundir alivio de aviso con eliminación de registros internos |
| 1.16 | Opción de exención por integrante en cooperativas pesqueras/silvícolas | Hasta $900,000 por integrante con requisitos de concesión/permiso federal, unanimidad, lista al 01-07-2026 y reporte mensual por integrante al día 17 siguiente; excesos pasan a revisión de ISR |

### Lo que se puede calcular en esta entrega

Se incorporaron funciones aritméticas puras, con importes en **centavos enteros de MXN**:

- RFA 1.2: estima el límite menor entre 10% de ingresos propios, $800,000, gastos elegibles ajustados y base disponible después de otras deducciones autorizadas. Distribuye el resultado proporcionalmente por categoría con redondeo determinista. El componente de gastos menores ajustado por la regla de proporciones del ejercicio anterior debe ser capturado y aprobado por el contador; el programa valida que cada gasto menor no exceda $5,000 y que el importe ajustado no supere los gastos documentados.
- RFA 1.4: hace screening de pagos diarios frente a $882/$630 y estima aritméticamente el 4% solo si un profesional confirmó elegibilidad y ejercicio de opción. Cuando hay pagos sobre el límite, no estima y redirige a cálculo ordinario de nómina.
- RFA 1.8: agrega pagos por mismo beneficiario/mes y verifica el umbral de $5,000.
- RFA 1.9: revisa el porcentaje de pagos de combustible por medios alternativos frente al 15% y la presencia de confirmación de permiso vigente por CFDI.

Ninguna función crea pólizas, timbra nómina, presenta declaraciones, determina deducibilidad ni sustituye el cálculo completo de ISR/IVA. La función de la regla 1.4 tampoco sustituye el tratamiento ordinario de salarios cuando el supuesto de la facilidad no se cumple.

## Cambios transversales para fiscalización

### Reforma CFF del 07-11-2025

El decreto reformó y adicionó numerosos artículos, incluyendo 17-H, 17-H Bis, 29-A, 29-A Bis, 30-B, 42, 49 Bis, 59, 81–84, 103–105, 113 Bis, 115 Ter y 141.

La implementación debe hacerse por artículo y transitorio, con versión de fuente y fecha efectiva individual. En especial:

- Conciliación entre CFDI, complementos, pagos bancarios, registro contable y declaraciones.
- Estado CSD solo respaldado por evidencia oficial del SAT; una diferencia interna es una alerta, no una restricción legal.
- Procedimiento del artículo 49 Bis separado de auditorías generales: original de la notificación, fecha de notificación, plazo calculado con calendario aplicable, evidencia, responsable y visto bueno profesional.
- CFDI asociado a operación real: contrato/pedido, bien/servicio, lote/entrega/recepción, transporte cuando aplique, factura, pago y asiento.

### Quinta modificación RMF 2026

El paquete registra:

- Periodo de vacaciones generales SAT: 18-12-2026 a 04-01-2027. Los trámites, promociones, solicitudes o aclaraciones presentados durante ese periodo se tienen por recibidos el 05-01-2027, conforme al artículo 12 CFF y la regla 2.1.6, fracción IV. No se debe extender automáticamente este calendario a plazos privados.
- Modificación de reglas 2.4.10 y 3.13.1 en opciones de inscripción al RFC por oficina virtual, incluidas personas físicas elegibles para RESICO.
- Adiciones de valores semanales para el cálculo del precio base del diésel en regla 11.7.3. Los valores se guardan por fecha/periodo; no se usa un valor único para todo el ejercicio.

### Anexo 29, segunda modificación

Requiere un adaptador de validaciones versionado para consultas/descargas de LCO, LRFC, L_CNE y validaciones adicionales de Anexo 20/complementos. No se debe simular que NODALTRA es un PAC ni reemplazar la certificación oficial del SAT.

## Modelo de datos funcional que debe usar el producto

1. **Perfil empresarial:** persona física/moral, forma legal, actividad real, proporción de ingresos por actividad, régimen, domicilio/estado, integrantes y relación de operación por cuenta de integrantes.
2. **Registro de actividad productiva:** ciclo/lote, tierra o unidad, animal/lote ganadero, cosecha/engorda, entradas, salidas, mermas, peso/calidad y responsable.
3. **Registro de operación:** pedido/contrato, proveedor/comprador, recepción/entrega, guía/traslado cuando aplique, CFDI XML, complemento, pago, banco, liquidación y asiento.
4. **Submayor por integrante:** ingresos, deducciones, impuestos, retenciones, liquidaciones, IVA y participación/UMA.
5. **Expediente de obligaciones:** fuente normativa, regla versionada, fecha de publicación, vigencia, ejercicio aplicable, evidencia, responsable y decisión profesional.
6. **Calendario de cumplimiento:** evento de autoridad y fecha de recepción original, días hábiles, plazo, recordatorios y confirmación de presentación.

No guardar e.firma/CSD privados, contraseñas ni tokens de SAT. No solicitar credenciales en lenguaje natural. Integraciones oficiales necesitan una autorización/canal legalmente permitido y secretos administrados fuera del perfil.

## Ruta de desarrollo

### Entregado en esta rama

- Catálogo de fuentes y reglas candidatas RFA 1.1–1.16 y controles CFF/RMF/CFDI.
- Endpoint autenticado de solo lectura: `GET /api/v1/fiscal/mx/2026/rule-pack`.
- Previews aritméticos RFA 1.2, 1.4, 1.8 y 1.9 con límites explícitos y pruebas unitarias.
- OpenAPI aditivo y tests para que los candidatos permanezcan no operativos.

### Siguiente etapa obligatoria antes de activar reglas

1. **Completado:** archivar bytes originales de las ocho fuentes y verificar SHA-256 contra `snapshots.lock.json`.
2. **Pendiente:** confirmar texto, transitorios, publicación, vigencia y ejercicio aplicable con una persona profesional independiente.
3. Reconciliar perfiles y campos obligatorios con documentos reales de SAT/RFC y evidencia de actividad, sin inferir un régimen.
4. Crear reglas tenant-scoped mediante el motor 0014. Tres personas distintas: autora, verificadora de fuente y aprobadora.
5. Ejecutar escenarios dorados por tipo de contribuyente y por año fiscal; revisión de contador independiente.
6. Activar primero alertas/papeles de trabajo y solo después considerar generación de obligaciones; no presentar impuestos sin aprobación.

## Criterio de aceptación

- Ninguna regla del paquete puede activar impuestos o tareas legales automáticamente.
- Toda regla debe apuntar a una fuente oficial y tener fechas explícitas.
- La fecha de publicación no sustituye a la vigencia ni al ejercicio al que aplica.
- El dato faltante produce desconocido/bloqueo, no una inferencia.
- Los cálculos usan centavos enteros y escenarios de prueba.
- Toda discrepancia detectada se presenta como alerta para revisión, no como conclusión de incumplimiento.
- No se suben datos reales de clientes ni se despliega producción como consecuencia de esta rama.

## Endpoints

- `GET /api/v1/fiscal/mx/2026/rule-pack` — requiere autenticación; devuelve fuentes públicas y candidatos; no requiere que el usuario pertenezca a una organización y no expone datos de clientes.
- Las reglas oficiales todavía no están importadas al catálogo tenant-scoped del motor Day Zero; esa importación solo procede después de la aprobación profesional.



## Archivo de fuentes originales

El procedimiento para capturar bytes originales de SAT/DOF/INEGI, calcular SHA-256 y conservar versiones inmutables está descrito en [MEXICO_FISCAL_SOURCE_ARCHIVE.md](MEXICO_FISCAL_SOURCE_ARCHIVE.md). El archivado técnico no equivale a validación jurídica ni activa obligaciones. El PR automatizado que contiene los bytes debe revisarse antes de integrarse.

## Transición al siguiente ejercicio

La legislación publicada en noviembre de 2026 con efectos desde 2027 se documenta por separado para no mezclar facilidades temporales de 2026 con el nuevo ejercicio: [Transición fiscal México 2027](MEXICO_FISCAL_BASELINE_2027.md).
