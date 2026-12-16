-- =====================================================
-- 003 - TRANSFERENCIAS DE MERCADO PAGO AUTOMÁTICAS
-- =====================================================
-- Requiere haber corrido 001 y 002.
-- Cómo usarlo: Supabase → SQL Editor → pegar todo → Run.
-- Se puede correr más de una vez sin problema.
--
-- Funcionamiento:
--   Un script de Google (ver automatizaciones/mercadopago-gmail/) lee los
--   emails "Tu transferencia fue enviada" de Mercado Pago y llama a
--   `importar_transferencia_mp(...)`. Esa función crea el gasto con forma de
--   pago "Mercado Pago" y lo marca para revisar la categoría.
--   Si ya le transferiste antes a la misma persona y elegiste una categoría,
--   se usa esa categoría automáticamente.
--
--   El script NO tiene acceso a la base: solo puede llamar a esta función,
--   y solo con un token secreto que se genera acá (se guarda cifrado).
-- =====================================================

-- Columnas nuevas en gastos -----------------------------
ALTER TABLE gastos
    ADD COLUMN IF NOT EXISTS origen TEXT DEFAULT 'manual',
    ADD COLUMN IF NOT EXISTS referencia_externa TEXT,
    ADD COLUMN IF NOT EXISTS destinatario TEXT,
    ADD COLUMN IF NOT EXISTS revisar BOOLEAN NOT NULL DEFAULT FALSE;

-- Un mismo email nunca se carga dos veces
CREATE UNIQUE INDEX IF NOT EXISTS uq_gastos_referencia_externa
    ON gastos (referencia_externa);

CREATE INDEX IF NOT EXISTS idx_gastos_revisar
    ON gastos (revisar) WHERE revisar;

-- Categoría y forma de pago que se usan por defecto
INSERT INTO categorias (nombre, color) VALUES ('Otros', '#6B7280')
    ON CONFLICT (nombre) DO NOTHING;
INSERT INTO formas_pago (nombre, color) VALUES ('Mercado Pago', '#F59E0B')
    ON CONFLICT (nombre) DO NOTHING;

-- Tokens para importar (solo se guarda el hash) ----------
CREATE TABLE IF NOT EXISTS tokens_importacion (
    id SERIAL PRIMARY KEY,
    nombre TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    ultimo_uso TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Nadie accede a esta tabla desde la app ni desde afuera
ALTER TABLE tokens_importacion ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tokens_importacion FROM anon, authenticated;

-- Genera un token nuevo. Se muestra UNA sola vez: copialo al script.
-- Uso (en el SQL Editor):  SELECT crear_token_importacion('Gmail de Mario');
CREATE OR REPLACE FUNCTION crear_token_importacion(p_nombre TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_token TEXT := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
BEGIN
    INSERT INTO tokens_importacion (nombre, token_hash)
    VALUES (p_nombre, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'));
    RETURN v_token;
END;
$$;

-- Solo se puede usar desde el SQL Editor de Supabase
REVOKE ALL ON FUNCTION crear_token_importacion(TEXT) FROM PUBLIC, anon, authenticated;

-- Importador ---------------------------------------------
-- Devuelve: 'creado', 'duplicado' o lanza error si el token no vale.
CREATE OR REPLACE FUNCTION importar_transferencia_mp(
    p_token TEXT,
    p_referencia TEXT,
    p_monto NUMERIC,
    p_fecha DATE,
    p_destinatario TEXT,
    p_detalle TEXT DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_token_id INTEGER;
    v_destinatario TEXT := left(btrim(coalesce(p_destinatario, '')), 120);
    v_categoria TEXT;
    v_filas INTEGER;
BEGIN
    SELECT id INTO v_token_id
    FROM tokens_importacion
    WHERE activo
      AND token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');

    IF v_token_id IS NULL THEN
        RAISE EXCEPTION 'Token de importación inválido' USING ERRCODE = '28000';
    END IF;

    IF p_referencia IS NULL OR length(p_referencia) > 200 THEN
        RAISE EXCEPTION 'Referencia inválida';
    END IF;
    IF p_monto IS NULL OR p_monto <= 0 OR p_monto > 100000000 THEN
        RAISE EXCEPTION 'Monto inválido';
    END IF;
    IF p_fecha IS NULL OR p_fecha > CURRENT_DATE + 1 OR p_fecha < CURRENT_DATE - 365 THEN
        RAISE EXCEPTION 'Fecha inválida';
    END IF;

    UPDATE tokens_importacion SET ultimo_uso = NOW() WHERE id = v_token_id;

    -- Aprender: misma categoría que la última transferencia ya revisada
    -- a la misma persona
    IF v_destinatario <> '' THEN
        SELECT categoria INTO v_categoria
        FROM gastos
        WHERE origen = 'mercadopago'
          AND NOT revisar
          AND lower(destinatario) = lower(v_destinatario)
        ORDER BY fecha DESC, id DESC
        LIMIT 1;
    END IF;

    INSERT INTO gastos (
        descripcion, monto, categoria, forma_pago, fecha,
        es_cuota, tipo_gasto, origen, referencia_externa,
        destinatario, revisar, notas
    ) VALUES (
        CASE WHEN v_destinatario <> ''
             THEN 'Transferencia a ' || v_destinatario
             ELSE 'Transferencia Mercado Pago' END,
        round(p_monto, 2),
        coalesce(v_categoria, 'Otros'),
        'Mercado Pago',
        p_fecha,
        FALSE, 'simple', 'mercadopago', p_referencia,
        nullif(v_destinatario, ''),
        v_categoria IS NULL,
        left('Importado del email de Mercado Pago. ' || coalesce(p_detalle, ''), 500)
    )
    ON CONFLICT (referencia_externa) DO NOTHING;

    GET DIAGNOSTICS v_filas = ROW_COUNT;
    RETURN CASE WHEN v_filas > 0 THEN 'creado' ELSE 'duplicado' END;
END;
$$;

-- El script llama sin login (con la anon key); la seguridad la da el token
REVOKE ALL ON FUNCTION importar_transferencia_mp(TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION importar_transferencia_mp(TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT) TO anon, authenticated;

-- Para desactivar un token (por ejemplo si se filtró):
--   UPDATE tokens_importacion SET activo = FALSE WHERE nombre = 'Gmail de Mario';
