# Transferencias de Mercado Pago que se cargan solas (Android)

Cada vez que transferís desde Mercado Pago, el celular muestra una
notificación ("Transferiste $ 5.000 ..."). La app gratuita **MacroDroid**
detecta esa notificación y se la manda a la app de gastos, que carga el gasto
con el monto, la fecha y a quién le transferiste.

- La forma de pago queda en **Mercado Pago** y la categoría en **Otros**, con
  un aviso **⚠️ Revisar categoría** en *Lista de Gastos*.
- Si ya le transferiste antes a la misma persona y elegiste una categoría, la
  usa sola y no pide revisar.
- Las notificaciones que no son transferencias enviadas (dinero recibido,
  promociones, etc.) se ignoran.

## ¿Por qué así?

- Mercado Pago ya no manda email por cada transferencia y no avisa a otras
  apps de las transferencias de una cuenta personal. La notificación del
  celular es lo único que llega siempre y al instante.
- El celular **no tiene acceso a la base de datos**: solo puede "anotar una
  transferencia" usando un token secreto. Si perdés el celular, se apaga con
  una línea (ver al final) y no permite leer ni borrar nada.

## Pasos (una sola vez, unos 10 minutos)

### 1. Preparar la base de datos

1. Supabase → **SQL Editor** → New query.
2. Pegá todo `BD/migraciones/003_importar_mercadopago.sql` → **Run**.
3. En otra query corré:
   ```sql
   SELECT crear_token_importacion('Celular de Mario');
   ```
   Copiá el texto largo que aparece (es el token; se muestra una sola vez).
   Pasátelo al celular, por ejemplo mandándotelo por WhatsApp a vos mismo
   (y borralo después de usarlo).

### 2. Configurar MacroDroid en el celular

1. Instalá **MacroDroid** desde Google Play (la versión gratis alcanza).
2. Tocá **Agregar macro** y ponele de nombre "Gastos Mercado Pago".
3. **Disparador** (➕ en la parte roja) → *Dispositivo / Notificación* →
   **Notificación recibida**. Elegí la app **Mercado Pago**. En "texto",
   elegí *Contiene* y escribí `transf`. La primera vez te pide permiso para
   leer notificaciones: dáselo.
4. **Acción** (➕ en la parte azul) → *Web* → **Solicitud HTTP** (HTTP Request):
   - Método: **POST**
   - URL: `https://TU-PROYECTO.supabase.co/rest/v1/rpc/importar_notificacion_mp`
     (la misma dirección que `VITE_SUPABASE_URL` en Vercel, más
     `/rest/v1/rpc/importar_notificacion_mp`)
   - Encabezados (Headers), agregá dos:
     - `apikey` = tu `VITE_SUPABASE_ANON_KEY`
     - `Authorization` = `Bearer ` + tu `VITE_SUPABASE_ANON_KEY` (con un espacio después de Bearer)
   - Cuerpo (Body), tipo **application/json**:
     ```json
     {"p_token": "EL-TOKEN-DEL-PASO-1", "p_titulo": "[notification_title]", "p_texto": "[notification]"}
     ```
     `[notification_title]` y `[notification]` los podés insertar con el botón
     de *texto mágico* (`...`) → "Título de la notificación" y "Texto de la
     notificación".
5. Guardá la macro (✔).
6. Para que no se corte: Ajustes de Android → Apps → MacroDroid → Batería →
   **Sin restricciones**.

### 3. Probar

Hacé una transferencia chica. En unos segundos debería aparecer en *Lista de
Gastos* con el aviso "Revisar categoría".

Si no aparece, en Supabase → SQL Editor corré:
```sql
SELECT created_at, titulo, texto, resultado FROM notificaciones_mp ORDER BY id DESC LIMIT 10;
```
- Si no hay nada: MacroDroid no está mandando (revisá la URL y los encabezados,
  y el registro de MacroDroid en *Registro del sistema*).
- Si dice `ignorado` o `sin_monto`: Mercado Pago escribe la notificación de otra
  forma. Pasá ese texto para ajustar el lector.

## Para Daly u otra persona de la familia

Cada uno repite los pasos 1.3, 2 y 3 en su propio celular, con su propio token
(`SELECT crear_token_importacion('Celular de Daly');`).

## Apagarlo

- En MacroDroid, desactivar la macro.
- O desde Supabase, desactivar el token (por ejemplo si perdés el celular):
  ```sql
  UPDATE tokens_importacion SET activo = FALSE WHERE nombre = 'Celular de Mario';
  ```
