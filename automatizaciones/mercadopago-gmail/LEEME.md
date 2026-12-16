# Transferencias de Mercado Pago que se cargan solas

Cuando hacés una transferencia desde Mercado Pago, te llega un email
"Tu transferencia fue enviada". Un pequeño script de Google que corre en tu
propia cuenta de Gmail lee esos emails cada 10 minutos y carga el gasto en la
app con el monto, la fecha y a quién le transferiste.

- La forma de pago queda en **Mercado Pago** y la categoría en **Otros**, con
  un aviso **⚠️ Revisar categoría** en *Lista de Gastos*.
- Si ya le transferiste antes a la misma persona y elegiste una categoría, la
  usa sola y no pide revisar.
- Nunca carga el mismo email dos veces.

## ¿Por qué así?

- Mercado Pago no avisa de las transferencias de una cuenta personal a otras
  apps; el email es lo único confiable.
- El script corre dentro de tu Google, gratis, y nadie más ve tus emails.
- El script **no tiene acceso a la base de datos**: solo puede "anotar una
  transferencia" usando un token secreto. Si algún día se filtra, se apaga con
  una línea (ver al final) y no permite leer ni borrar nada.

## Pasos (una sola vez, unos 10 minutos)

### 0. Que Mercado Pago te mande el email

En tu Gmail el último aviso de transferencia es de junio de 2025, así que
puede que estén apagados. Entrá a
<https://www.mercadopago.com.ar/communication-preferences> (o en la app:
Tu perfil → Configuración → Notificaciones) y activá los avisos por **email**
de transferencias / dinero enviado. Después hacé una transferencia chica y
fijate que llegue el email "Tu transferencia fue enviada".

### 1. Preparar la base de datos

1. Supabase → **SQL Editor** → New query.
2. Pegá todo `BD/migraciones/003_importar_mercadopago.sql` → **Run**.
3. En otra query corré:
   ```sql
   SELECT crear_token_importacion('Gmail de Mario');
   ```
   Copiá el texto largo que aparece (es el token; se muestra una sola vez).

### 2. Crear el script en Google

1. Entrá a <https://script.google.com> con tu cuenta de Gmail → **Nuevo proyecto**.
2. Ponele de nombre "Gastos Mercado Pago".
3. Borrá lo que hay en `Código.gs` y pegá todo el contenido de
   `automatizaciones/mercadopago-gmail/Codigo.gs`. Guardá (💾).
4. Engranaje ⚙️ (**Configuración del proyecto**) → abajo de todo
   **Propiedades del script** → *Agregar propiedad*, tres veces:

   | Propiedad           | Valor                                                    |
   |---------------------|----------------------------------------------------------|
   | `SUPABASE_URL`      | la misma `VITE_SUPABASE_URL` que usa la app en Vercel     |
   | `SUPABASE_ANON_KEY` | la misma `VITE_SUPABASE_ANON_KEY`                         |
   | `TOKEN_IMPORTACION` | el token que copiaste en el paso 1                       |

### 3. Probar y activar

1. Volvé al editor (`< >`). Arriba, en el selector de funciones, elegí
   **probar** → **Ejecutar**.
2. Google pide permisos. Como el script es tuyo dice "Google no verificó esta
   app": tocá *Configuración avanzada* → *Ir a Gastos Mercado Pago* → *Permitir*.
3. Abajo aparece lo que leyó de tus últimas transferencias (monto y nombre).
   Esto **no** carga nada.
4. Elegí **instalar** → **Ejecutar**. Listo: desde ahora revisa Gmail cada
   10 minutos. La primera vez carga las transferencias de los últimos 30 días.

Los emails ya cargados quedan con la etiqueta `gastos/importado` en Gmail. Si
alguno no se pudo leer, queda con `gastos/no-se-pudo-importar` y lo cargás a mano.

## Para Daly u otra persona de la familia

Cada uno repite los pasos 1.3, 2 y 3 en su propio Gmail, con su propio token
(`SELECT crear_token_importacion('Gmail de Daly');`).

## Apagarlo

- En script.google.com → ⏰ **Activadores** → borrar el activador.
- O desde Supabase, desactivar el token:
  ```sql
  UPDATE tokens_importacion SET activo = FALSE WHERE nombre = 'Gmail de Mario';
  ```
