# Gastos Notificaciones (Android)

App propia que reemplaza a la macro de MacroDroid: lee las notificaciones de
Mercado Pago y las manda a la función `importar_notificacion_mp` de Supabase
(ver `BD/migraciones/003_importar_mercadopago.sql`). La base hace el resto:
saca el monto y el destinatario y carga el gasto.

- Solo mira la app de Mercado Pago (`com.mercadopago.wallet`) y solo
  notificaciones que dicen "transf" o "envia". Ninguna otra notificación sale
  del celular.
- La URL, la anon key y el token quedan guardados solo en el celular.

## Instalar

1. En GitHub → **Actions** → **App Android** → la última ejecución en verde →
   descargá `gastos-notificaciones-apk` (es un .zip con el `.apk` adentro).
2. Pasá el `.apk` al celular y abrilo. Android pide permiso para instalar apps
   de esa fuente: dáselo.
3. Abrí **Gastos Notificaciones**:
   - **Permitir leer notificaciones** → activá *Gastos Notificaciones*.
   - Completá la URL de Supabase, la anon key y el token (el mismo de
     `SELECT crear_token_importacion('Celular de Mario');`, ver
     `automatizaciones/mercadopago-android/LEEME.md`) → **Guardar**.
   - **Probar conexión**: tiene que decir "Conexión correcta". No crea ningún
     gasto.
4. Si usabas la macro de MacroDroid, desactivala para no mandar todo dos veces
   (la base igual descarta duplicados de los últimos 10 minutos).

## Si algo no anda

La sección **Últimos envíos** muestra cada notificación mandada y la
respuesta de la base: `creado`, `duplicado`, `ignorado`, `sin_monto` o el
error. También está la tabla `notificaciones_mp` en Supabase.
