# Control de Gastos con Tarjetas

App web para registrar gastos familiares, compras en cuotas y tarjetas de crédito.
Hecha con React + Vite + Tailwind, datos en Supabase y publicada en Vercel.

## Puesta en marcha

1. `npm install`
2. Copiá `.env.example` como `.env` y completá la URL y la *anon key* de Supabase.
3. `npm run dev`

> Nunca subas `.env` ni contraseñas al repositorio: ya están en `.gitignore`.

## Acceso solo para la familia

La app pide iniciar sesión con un link mágico por email. Solo entran los emails
cargados en la tabla `miembros_familia`.

1. Editá los emails en `BD/migraciones/001_acceso_familiar.sql` y corrélo en
   Supabase → SQL Editor.
2. En Supabase → Authentication → URL Configuration, agregá la URL de la app en
   *Site URL* y *Redirect URLs*.
3. Para sumar a alguien más:
   `INSERT INTO miembros_familia (email, nombre) VALUES ('email@ejemplo.com', 'Nombre');`

## Gastos fijos automáticos

En la sección **Gastos Fijos** se cargan servicios y suscripciones. Cada vez que
alguien abre la app se generan los gastos que vencieron desde la última vez
(sin duplicados). Requiere correr `BD/migraciones/002_gastos_recurrentes.sql`.
Opcionalmente se puede programar con pg_cron (instrucciones al final del script).

## Transferencias de Mercado Pago automáticas

En un celular Android, la app MacroDroid detecta la notificación "Transferiste
$ ..." de Mercado Pago y carga la transferencia como gasto, marcado para
revisar la categoría. Requiere `BD/migraciones/003_importar_mercadopago.sql`.
Pasos en `automatizaciones/mercadopago-android/LEEME.md`.

## Instalar en el celular

Abrí la app en el navegador del celular y elegí "Agregar a pantalla de inicio".
Manteniendo apretado el ícono aparecen accesos directos a *Nuevo gasto* y
*Cuotas pendientes*.

## Base de datos

- `BD/control-gastos-2.sql`: esquema completo.
- `BD/migraciones/`: cambios posteriores, en orden.
