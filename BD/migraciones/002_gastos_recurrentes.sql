-- =====================================================
-- 002 - GASTOS RECURRENTES AUTOMÁTICOS
-- =====================================================
-- Requiere haber corrido 001_acceso_familiar.sql.
-- Cómo usarlo: Supabase → SQL Editor → pegar todo → Run.
-- Se puede correr más de una vez sin problema.
--
-- Funcionamiento:
--   Cada gasto recurrente (luz, internet, Netflix, cuota del colegio...)
--   genera automáticamente su gasto en la fecha que corresponde.
--   La app llama a `generar_gastos_recurrentes()` al abrirse; opcionalmente
--   se puede programar con pg_cron (ver al final).
--   Si borrás un gasto generado, no se vuelve a crear.
-- =====================================================

-- Columnas nuevas
ALTER TABLE gastos_recurrentes
    ADD COLUMN IF NOT EXISTS tarjeta_credito_id INTEGER
        REFERENCES tarjetas_credito(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS generado_hasta DATE;

ALTER TABLE gastos_recurrentes
    ALTER COLUMN frecuencia SET DEFAULT 'mensual';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_frecuencia_recurrente'
    ) THEN
        ALTER TABLE gastos_recurrentes
            ADD CONSTRAINT chk_frecuencia_recurrente
            CHECK (frecuencia IN ('mensual', 'anual'));
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_dia_pago_recurrente'
    ) THEN
        ALTER TABLE gastos_recurrentes
            ADD CONSTRAINT chk_dia_pago_recurrente
            CHECK (dia_pago IS NULL OR dia_pago BETWEEN 1 AND 31);
    END IF;
END $$;

DROP TRIGGER IF EXISTS update_gastos_recurrentes_updated_at ON gastos_recurrentes;
CREATE TRIGGER update_gastos_recurrentes_updated_at
    BEFORE UPDATE ON gastos_recurrentes
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE gastos
    ADD COLUMN IF NOT EXISTS gasto_recurrente_id INTEGER
        REFERENCES gastos_recurrentes(id) ON DELETE SET NULL;

-- Evita duplicados si dos personas abren la app al mismo tiempo
CREATE UNIQUE INDEX IF NOT EXISTS uq_gastos_recurrente_fecha
    ON gastos (gasto_recurrente_id, fecha);

-- Generador ------------------------------------------------
-- Corre con los permisos de quien la llama (SECURITY INVOKER), así que
-- las reglas de acceso de la familia se siguen aplicando.
CREATE OR REPLACE FUNCTION generar_gastos_recurrentes()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    r RECORD;
    hoy DATE := (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::DATE;
    mes DATE;
    dia INTEGER;
    ultimo_dia INTEGER;
    fecha_gasto DATE;
    desde DATE;
    filas INTEGER;
    creados INTEGER := 0;
BEGIN
    FOR r IN
        SELECT * FROM gastos_recurrentes
        WHERE activo
          AND fecha_inicio <= hoy
          AND (generado_hasta IS NULL OR generado_hasta < hoy)
        FOR UPDATE
    LOOP
        desde := COALESCE(r.generado_hasta + 1, r.fecha_inicio);
        mes := date_trunc('month', desde)::DATE;

        WHILE mes <= hoy LOOP
            IF r.frecuencia = 'mensual'
               OR (r.frecuencia = 'anual'
                   AND EXTRACT(MONTH FROM mes) = EXTRACT(MONTH FROM r.fecha_inicio)) THEN
                dia := COALESCE(r.dia_pago, EXTRACT(DAY FROM r.fecha_inicio)::INTEGER);
                ultimo_dia := EXTRACT(DAY FROM (mes + INTERVAL '1 month - 1 day'))::INTEGER;
                fecha_gasto := mes + (LEAST(dia, ultimo_dia) - 1);

                IF fecha_gasto >= desde
                   AND fecha_gasto <= hoy
                   AND (r.fecha_fin IS NULL OR fecha_gasto <= r.fecha_fin) THEN
                    INSERT INTO gastos (
                        descripcion, monto, categoria, forma_pago, fecha,
                        es_cuota, tipo_gasto, tarjeta_credito_id,
                        gasto_recurrente_id, usuario_id, notas
                    ) VALUES (
                        r.descripcion, r.monto, r.categoria, r.forma_pago, fecha_gasto,
                        FALSE, 'simple', r.tarjeta_credito_id,
                        r.id, r.usuario_id, 'Generado automáticamente (gasto recurrente)'
                    )
                    ON CONFLICT (gasto_recurrente_id, fecha) DO NOTHING;
                    GET DIAGNOSTICS filas = ROW_COUNT;
                    creados := creados + filas;
                END IF;
            END IF;
            mes := (mes + INTERVAL '1 month')::DATE;
        END LOOP;

        UPDATE gastos_recurrentes SET generado_hasta = hoy WHERE id = r.id;
    END LOOP;

    RETURN creados;
END;
$$;

REVOKE ALL ON FUNCTION generar_gastos_recurrentes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION generar_gastos_recurrentes() TO authenticated;

-- Opcional: que se generen solos aunque nadie abra la app -----------
-- 1. Supabase → Database → Extensions → activar "pg_cron".
-- 2. Descomentar y correr:
-- SELECT cron.schedule(
--     'gastos-recurrentes-diario',
--     '0 9 * * *',  -- todos los días 09:00 UTC (06:00 en Argentina)
--     $$ SELECT generar_gastos_recurrentes(); $$
-- );
