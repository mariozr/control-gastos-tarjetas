-- =====================================================
-- 001 - ACCESO SOLO PARA LA FAMILIA
-- =====================================================
-- Qué hace:
--   1. Crea la tabla `miembros_familia` con los emails autorizados.
--   2. Crea la función `es_miembro_familia()` que usa la app y las reglas.
--   3. Borra TODAS las reglas (policies) actuales de las tablas de la app
--      y crea reglas nuevas: solo los miembros logueados pueden leer y
--      escribir. Los datos son compartidos por toda la familia.
--   4. Guarda automáticamente quién cargó cada gasto/tarjeta (usuario_id).
--
-- Cómo usarlo:
--   a) Editá la lista de emails del paso 1 (más abajo).
--   b) En Supabase: SQL Editor → New query → pegá todo → Run.
--   c) En Authentication → URL Configuration, agregá la URL de la app
--      (https://control-gastos-tarjetas.vercel.app) en "Site URL" y en
--      "Redirect URLs", para que funcione el link mágico por email.
--
-- Se puede correr más de una vez sin problema.
-- =====================================================

-- 1. Miembros autorizados --------------------------------
CREATE TABLE IF NOT EXISTS miembros_familia (
    email TEXT PRIMARY KEY,
    nombre TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE miembros_familia ENABLE ROW LEVEL SECURITY;

-- ✏️ EDITAR: un renglón por integrante de la familia (email en minúsculas)
INSERT INTO miembros_familia (email, nombre) VALUES
    ('marioadolfozarza@gmail.com', 'Mario')
    , ('albadalilacoronel@gmail.com', 'Daly')
    -- , ('otro-email@ejemplo.com', 'Nombre')
ON CONFLICT (email) DO NOTHING;

-- 2. Función de verificación ------------------------------
CREATE OR REPLACE FUNCTION es_miembro_familia()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM miembros_familia
        WHERE email = lower(auth.jwt() ->> 'email')
    );
$$;

REVOKE ALL ON FUNCTION es_miembro_familia() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION es_miembro_familia() TO authenticated;

-- 3. Reglas de acceso -------------------------------------
DO $$
DECLARE
    t TEXT;
    p RECORD;
    tablas TEXT[] := ARRAY[
        'miembros_familia', 'categorias', 'formas_pago', 'entidades',
        'tarjetas_credito', 'gastos', 'presupuestos', 'gastos_recurrentes',
        'resumenes_tarjeta', 'pagos_tarjeta', 'etiquetas', 'gastos_etiquetas'
    ];
BEGIN
    FOREACH t IN ARRAY tablas LOOP
        IF to_regclass('public.' || t) IS NULL THEN
            CONTINUE;
        END IF;

        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);

        -- Borrar reglas anteriores (incluidas las que dejaban ver datos
        -- con usuario_id NULL a cualquiera)
        FOR p IN
            SELECT policyname FROM pg_policies
            WHERE schemaname = 'public' AND tablename = t
        LOOP
            EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
        END LOOP;

        -- El usuario anónimo (sin login) no accede a nada
        EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);

        IF t = 'miembros_familia' THEN
            -- Los miembros pueden ver la lista, pero no modificarla desde la app
            EXECUTE format(
                'CREATE POLICY "Familia ve miembros" ON public.%I
                 FOR SELECT TO authenticated USING (es_miembro_familia())', t);
        ELSE
            EXECUTE format(
                'CREATE POLICY "Familia accede a todo" ON public.%I
                 FOR ALL TO authenticated
                 USING (es_miembro_familia())
                 WITH CHECK (es_miembro_familia())', t);
        END IF;
    END LOOP;
END $$;

-- Las vistas respetan las reglas de las tablas (Postgres 15+)
DO $$
DECLARE v TEXT;
BEGIN
    FOREACH v IN ARRAY ARRAY['vista_gastos_por_mes', 'vista_resumen_mensual', 'vista_cuotas_pendientes'] LOOP
        IF to_regclass('public.' || v) IS NOT NULL THEN
            EXECUTE format('ALTER VIEW public.%I SET (security_invoker = true)', v);
            EXECUTE format('REVOKE ALL ON public.%I FROM anon', v);
        END IF;
    END LOOP;
END $$;

-- 4. Registrar quién cargó cada cosa ----------------------
ALTER TABLE gastos             ALTER COLUMN usuario_id SET DEFAULT auth.uid();
ALTER TABLE tarjetas_credito   ALTER COLUMN usuario_id SET DEFAULT auth.uid();
ALTER TABLE gastos_recurrentes ALTER COLUMN usuario_id SET DEFAULT auth.uid();
ALTER TABLE presupuestos       ALTER COLUMN usuario_id SET DEFAULT auth.uid();
ALTER TABLE pagos_tarjeta      ALTER COLUMN usuario_id SET DEFAULT auth.uid();
