# Ruta al primer cliente — NODALTRA Accounting OS

## Objetivo
Conseguir un primer contrato pagado sin vender como terminado lo que aún es una especificación. Empezar con un servicio asistido por el fundador, no con automatización fiscal autónoma.

## Oferta inicial
Diagnóstico de operación contable y piloto de organización documental para un despacho contable o una pyme. Alcance: un proceso, un responsable, un conjunto pequeño de documentos autorizados y un entregable verificable. El contador del cliente conserva la revisión y toda decisión fiscal. No prometer declaraciones, timbrado, integraciones ni cumplimiento automático.

## Captación sin inversión
1. Elegir 20 despachos contables o negocios locales con dolor de recolección documental.
2. Contactar individualmente por canales públicos, con mensaje breve y sin spam; pedir una conversación de 15 minutos.
3. Preguntar por volumen, retrasos, horas de seguimiento y errores; identificar un proceso repetible.
4. Ofrecer un diagnóstico de alcance fijo y, si hay encaje, un piloto pagado con entregables, precio y fechas por escrito.
5. No solicitar información sensible en la prospección. Usar datos ficticios en la demostración. Antes de recibir datos reales acordar confidencialidad, tratamiento, acceso, retención y eliminación.

## Mensaje de apertura
Hola, estoy desarrollando una solución para reducir el seguimiento manual de documentos contables. Estoy buscando un despacho para un piloto acotado y supervisado. ¿Te interesaría una llamada de 15 minutos para entender cómo reciben y verifican los documentos hoy? No necesito acceso a datos de clientes para esta conversación.

## Entrega y aceptación
- Acordar proceso, alcance, responsable, plazo, precio y exclusiones.
- Medir línea base: tiempo de seguimiento, documentos faltantes y retrabajo.
- Entregar mapa del proceso, checklist y propuesta de mejora; ejecutar piloto solo con datos autorizados y controles adecuados.
- Comparar resultados contra línea base y documentar límites; solicitar testimonio únicamente con permiso.
- Si no existe aplicación funcional verificada, vender diagnóstico manual explícitamente; no vender acceso a software operativo.

## Puertas de lanzamiento
El repositorio ya conserva los paquetes originales (80 archivos v4 + 26 Trust & Integrity) con 108/108 hashes verificados desde checkout remoto limpio. El OpenAPI consolidado está reconciliado a 98 rutas / 105 operaciones; CI valida paridad de fuente, API, Portal, PostgreSQL 17, RLS, aislamiento y backup/restore sintético. Esto no demuestra todavía contabilidad completa ni producción. Antes de operar con datos reales: provisionar infraestructura dedicada, configurar identidad real, desplegar staging, completar el recorrido E2E, hacer restore real, revisión de seguridad/privacidad, golden tests contables y revisión profesional. M27/M28 siguen especificados pero sin handlers runtime; no venderlos como funcionalidades disponibles. No prometer ausencia de errores. El Issue #1 pertenece a un trabajo histórico de Koffein y no es un gate de Accountant. Mantener el repositorio público por ahora; no publicar datos de clientes ni credenciales.

## Seguimiento comercial
Registrar en una hoja privada: prospecto, contacto público, fecha, problema, siguiente paso, estado y resultado. Meta inicial: 20 contactos relevantes, 5 conversaciones y 1 propuesta; son objetivos de actividad, no garantía de venta.
