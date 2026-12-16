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

## Base de datos

- `BD/control-gastos-2.sql`: esquema completo.
- `BD/migraciones/`: cambios posteriores, en orden.
