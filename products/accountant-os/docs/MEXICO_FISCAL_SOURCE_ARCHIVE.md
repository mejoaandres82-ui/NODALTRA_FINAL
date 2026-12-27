# Archivo oficial de fuentes fiscales mexicanas

## Objetivo

Este flujo conserva bytes originales de los documentos públicos referenciados por los paquetes fiscales México 2026 y 2027. El proceso crea nombres de archivo basados en SHA-256 y un registro append-only. No convierte una URL en evidencia verificada por sí misma.

## Fuentes admitidas

El manifiesto `specification/source-archive/mexico/sources.json` contiene diez fuentes SAT, DOF e INEGI: ocho ya están archivadas y dos dependencias nuevas (LIF 2026 y UMA 2025) permanecen en cola de captura antes de poder enlazarse con la API. El descargador solo acepta HTTPS en los hosts exactos:

- `sat.gob.mx` y `www.sat.gob.mx`
- `dof.gob.mx` y `www.dof.gob.mx`
- `inegi.org.mx` y `www.inegi.org.mx`

Cada redirección también se valida. Se rechazan credenciales en URL, puertos, fragmentos, hosts parecidos y respuestas parciales. Cada fuente tiene un máximo de bytes independiente y una firma de formato esperada (PDF o HTML).

## Ejecución

Desde `products/accountant-os`:

```bash
python tools/archive_mx_fiscal_sources.py
python tools/validate_mx_fiscal_sources.py --verify-snapshots --verify-api-bindings
```

La ejecución automática comienza cuando cambia el archivador o su manifiesto en `main`, y también puede iniciarse manualmente desde GitHub Actions mediante `workflow_dispatch`. La automatización:

1. Descarga únicamente las URL del manifiesto.
2. Valida host, redirecciones, código HTTP, Content-Type, firma y tamaño.
3. Calcula SHA-256 de los bytes originales.
4. Guarda cada versión como `snapshots/<SOURCE_ID>/<SHA256>.<pdf|html>`.
5. Añade una entrada al archivo `snapshots.lock.json`; nunca sobrescribe snapshots anteriores.
6. Verifica de nuevo los bytes y publica un branch de snapshots para revisión. El branch contiene los documentos y `snapshots.lock.json`; debe abrirse como PR separado antes de integrar los bytes al repositorio.

Un cambio de contenido genera un nuevo archivo por hash; los snapshots previos se conservan. Volver a descargar exactamente los mismos bytes es idempotente.

## Separación entre integridad y validez legal

`SHA-256` demuestra que los bytes almacenados no han cambiado respecto del hash registrado. No demuestra por sí solo que:

- el documento sea la versión jurídicamente aplicable a una operación concreta;
- la transcripción de artículos, transitorios y fechas sea correcta;
- el contribuyente cumpla los requisitos;
- el criterio fiscal esté aprobado por un contador o abogado.

El lock mantiene `legalVerificationStatus=pending_independent_professional_review`. No modifica el estado de los candidatos en `mx-fiscal-2026.ts` ni `mx-fiscal-2027.ts`, ni activa reglas del catálogo tenant-scoped 0014. La activación sigue exigiendo verificación profesional independiente y aprobación por un tercero.

## Integridad y seguridad

- No se solicitan ni almacenan contraseñas, e.firma, CSD, tokens SAT ni datos de contribuyentes.
- Los documentos se tratan como datos no confiables; el flujo no ejecuta contenido descargado.
- Los archivos con nombre de contenido SHA-256 son inmutables por diseño; una fuente que cambia añade otra versión.
- El branch publicado se convierte en un PR revisable; los bytes no se integran a `main` hasta que ese PR pase CI y revisión.
- El workflow no despliega ni modifica bases de datos.
- El tamaño máximo por fuente evita respuestas arbitrariamente grandes.

## Pruebas

`tools/test_archive_mx_fiscal_sources.py` cubre la lista de fuentes, hosts engañosos, credenciales, puertos, formato, idempotencia, append-only y detección de manipulación de bytes.


## Estado de captura al 27-12-2026

El lock base contiene ocho snapshots verificados. El manifiesto añade LIF 2026 y UMA 2025 como fuentes con `apiBindingRequired=false`; hasta su captura, el validador permite que permanezcan ausentes del lock y no las expone en los módulos API. El objetivo es completar diez snapshots y luego cambiar ambas fuentes a `apiBindingRequired=true` en un PR separado. El estado legal del lock permanece `pending_independent_professional_review`; ningún candidato fiscal se activa por esta captura.
