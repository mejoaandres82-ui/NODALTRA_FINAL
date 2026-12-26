# M28 — Obligaciones, registros externos y flujos operativos del negocio

## Finalidad

Un negocio no está listo para contabilidad solo porque tenga RFC y catálogo de cuentas. El sistema debe conocer qué obligaciones le aplican, qué registros o certificados externos necesita, qué canales generan hechos económicos y cómo llegan al registro contable.

## Matriz de aplicabilidad

La evaluación usa como mínimo: país, estado/municipio, forma jurídica, régimen fiscal, actividades económicas, sector, sucursales, trabajadores, canales de venta, inventarios, importaciones/exportaciones, activos, financiamiento y contratos.

Cada requisito queda como `required`, `conditional`, `not_applicable` o `unknown`. `not_applicable` requiere razonamiento y evidencia del alcance. `unknown` bloquea la activación de los procesos que dependan de ese requisito. La matriz registra fuente, autoridad, versión, publicación, vigencia, alcance, responsable y próxima revisión.

## Inscripciones y registros externos

El registro contempla, cuando aplique: RFC; e.firma y certificado de sello digital; registros patronales; obligaciones estatales de nómina; INFONAVIT; licencias municipales/sectoriales; registro comercial; cuentas bancarias; procesadores de pago y otras autorizaciones.

NODALTRA no suplanta al representante, fedatario, autoridad ni profesional. Prepara el expediente, rastrea la gestión, valida los datos disponibles y conserva constancias. Los secretos criptográficos y credenciales no se guardan en PostgreSQL; solo se almacena una referencia a un gestor de secretos autorizado, con permisos y auditoría.

## Mapeo de flujos económicos

Cada fuente se mapea desde el sistema de origen hasta el evento, submayor, cuenta contable, dimensiones y documentos requeridos. Ejemplos:

- POS/efectivo/tarjeta → venta → CFDI cuando corresponda → cuenta por cobrar/cobro → depósito bancario → conciliación.
- Ecommerce/pasarela → orden → venta/devolución → comisión → liquidación neta → conciliación bruta/neto.
- Compra → solicitud/orden → recepción → CFDI → cuenta por pagar → pago → banco.
- Nómina → incidencias → cálculo → CFDI → pasivo → dispersión → banco → cuotas y retenciones.
- Inventario/producción → movimiento físico → costo → consumo/venta → registro contable.
- Financiamiento → contrato → disposición → principal/interés → pagos → conciliación.

## Gate de activación

Cada canal material debe contar con dueño, conector o procedimiento de captura, mapping aprobado, esquema de datos, llave idempotente, control de secuencias, conciliación de totales y prueba de recuperación. La organización no se activa si un canal crítico conocido puede generar operaciones fuera de NODALTRA.

## Privacidad y credenciales

Solo se recopilan datos necesarios y pertinentes. Los documentos se capturan en portal autenticado. e.firma, claves privadas bancarias y contraseñas nunca se almacenan en tablas ordinarias ni se envían a modelos de lenguaje. Se conservan referencias seguras a bóvedas autorizadas y metadata de verificación.
