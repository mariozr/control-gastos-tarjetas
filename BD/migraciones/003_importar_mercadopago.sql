-- =====================================================
-- 003 - TRANSFERENCIAS DE MERCADO PAGO AUTOMÁTICAS
-- =====================================================
-- Requiere haber corrido 001 y 002.
-- Cómo usarlo: Supabase → SQL Editor → pegar todo → Run.
-- Se puede correr más de una vez sin problema.
--
-- Funcionamiento:
--   En el celular (Android), la app MacroDroid detecta la notificación de
--   Mercado Pago "Transferiste $ ..." y llama a `importar_notificacion_mp(...)`
--   (ver automatizaciones/mercadopago-android/LEEME.md). Esa función saca el
--   monto y el destinatario, y crea el gasto con forma de pago "Mercado Pago",
--   marcado para revisar la categoría.
--   Si ya le transferiste antes a la misma persona y elegiste una categoría,
--   se usa esa categoría automáticamente.
--
--   El celular NO tiene acceso a la base: solo puede llamar a esta función,
--   y solo con un token secreto que se genera acá (se guarda cifrado).
-- =====================================================

-- Columnas nuevas en gastos -----------------------------
ALTER TABLE gastos
    ADD COLUMN IF NOT EXISTS origen TEXT DEFAULT 'manual',
    ADD COLUMN IF NOT EXISTS referencia_externa TEXT,
    ADD COLUMN IF NOT EXISTS destinatario TEXT,
    ADD COLUMN IF NOT EXISTS revisar BOOLEAN NOT NULL DEFAULT FALSE;

-- Una misma transferencia nunca se carga dos veces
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
-- Uso (en el SQL Editor):  SELECT crear_token_importacion('Celular de Mario');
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
        left('Importado de Mercado Pago. ' || coalesce(p_detalle, ''), 500)
    )
    ON CONFLICT (referencia_externa) DO NOTHING;

    GET DIAGNOSTICS v_filas = ROW_COUNT;
    RETURN CASE WHEN v_filas > 0 THEN 'creado' ELSE 'duplicado' END;
END;
$$;

-- El script llama sin login (con la anon key); la seguridad la da el token
REVOKE ALL ON FUNCTION importar_transferencia_mp(TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION importar_transferencia_mp(TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT) TO anon, authenticated;

-- Notificaciones del celular -----------------------------
-- Registro de lo que llega, para poder ajustar el lector si Mercado Pago
-- cambia el texto de sus notificaciones. Solo lo ve la familia.
CREATE TABLE IF NOT EXISTS notificaciones_mp (
    id SERIAL PRIMARY KEY,
    titulo TEXT,
    texto TEXT,
    resultado TEXT,
    gasto_referencia TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE notificaciones_mp ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON notificaciones_mp FROM anon;
DROP POLICY IF EXISTS "Familia ve notificaciones" ON notificaciones_mp;
CREATE POLICY "Familia ve notificaciones" ON notificaciones_mp
    FOR SELECT TO authenticated USING (es_miembro_familia());

-- Recibe el título y el texto tal cual los muestra el celular.
-- Devuelve: 'creado', 'duplicado', 'ignorado' (no es una transferencia
-- enviada) o 'sin_monto' (parecía una transferencia pero no entendí el monto).
CREATE OR REPLACE FUNCTION importar_notificacion_mp(
    p_token TEXT,
    p_titulo TEXT,
    p_texto TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_completo TEXT := left(regexp_replace(
        coalesce(p_titulo, '') || ' ' || coalesce(p_texto, ''), '\s+', ' ', 'g'), 1000);
    v_monto_txt TEXT;
    v_monto NUMERIC;
    v_destinatario TEXT;
    v_referencia TEXT;
    v_resultado TEXT;
    v_hoy DATE := (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::DATE;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM tokens_importacion
        WHERE activo
          AND token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
    ) THEN
        RAISE EXCEPTION 'Token de importación inválido' USING ERRCODE = '28000';
    END IF;

    -- Solo transferencias que salen de tu cuenta
    IF v_completo !~* '(transferiste|enviaste|transferencia (fue )?enviada|ya enviamos tu transferencia)'
       OR v_completo ~* '(recibiste|te transfiri|te envi[oó])' THEN
        v_resultado := 'ignorado';
    ELSE
        -- "$ 620.000" / "$ 140.905,33" / "$1000"
        v_monto_txt := substring(v_completo FROM '\$\s*([0-9][0-9.]*(?:,[0-9]{1,2})?)');
        IF v_monto_txt IS NOT NULL THEN
            v_monto := replace(replace(v_monto_txt, '.', ''), ',', '.')::NUMERIC;
        END IF;

        -- "... $ 5.000 a Karen Paola Pereyra" / "A Karen Paola Pereyra"
        v_destinatario := btrim(substring(v_completo FROM
            '\$\s*[0-9][0-9.,]*\s+(?:a|para)\s+([^.!\n$]+)'));
        IF v_destinatario IS NULL THEN
            v_destinatario := btrim(substring(v_completo FROM
                '(?:^|\s)(?:[Aa]|[Pp]ara)\s+([A-ZÁÉÍÓÚÑ][^.!\n$]+)'));
        END IF;
        IF v_destinatario IS NULL THEN
            v_destinatario := btrim(substring(v_completo FROM
                '[Aa]pellido:\s*([^.!\n$]+)'));
        END IF;
        -- Cortar datos extra que vengan pegados al nombre
        v_destinatario := nullif(btrim(regexp_replace(v_destinatario,
            '\s+(CUIT|CUIL|Entidad|CBU|CVU|N[uú]mero)\M.*$', '', 'i')), '');

        IF v_monto IS NULL OR v_monto <= 0 THEN
            v_resultado := 'sin_monto';
        ELSIF EXISTS (
            -- La misma notificación a veces llega dos veces
            SELECT 1 FROM notificaciones_mp
            WHERE resultado = 'creado'
              AND texto = coalesce(p_texto, '')
              AND titulo = coalesce(p_titulo, '')
              AND created_at > NOW() - INTERVAL '10 minutes'
        ) THEN
            v_resultado := 'duplicado';
        ELSE
            v_referencia := 'notif:' || md5(v_completo || clock_timestamp()::TEXT);
            v_resultado := importar_transferencia_mp(
                p_token, v_referencia, v_monto, v_hoy, v_destinatario,
                'Notificación: ' || v_completo);
        END IF;
    END IF;

    INSERT INTO notificaciones_mp (titulo, texto, resultado, gasto_referencia)
    VALUES (coalesce(p_titulo, ''), coalesce(p_texto, ''), v_resultado, v_referencia);

    -- Guardar solo las últimas 200
    DELETE FROM notificaciones_mp
    WHERE id <= (SELECT max(id) - 200 FROM notificaciones_mp);

    RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION importar_notificacion_mp(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION importar_notificacion_mp(TEXT, TEXT, TEXT) TO anon, authenticated;

-- Para desactivar un token (por ejemplo si se filtró):
--   UPDATE tokens_importacion SET activo = FALSE WHERE nombre = 'Celular de Mario';
