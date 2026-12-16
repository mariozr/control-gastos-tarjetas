// components/GastosRecurrentes.jsx
// Gastos fijos que se cargan solos cada mes (o cada año).
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../config/supabase";
import { formatearMonto } from "../utils/formatearMonto";
import { dateToString } from "../utils/fechas";

const inputClase =
  "w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white";
const labelClase =
  "block text-sm font-medium text-gray-700 dark:text-gray-400 mb-1";

const ayer = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return dateToString(d);
};

const formularioVacio = () => ({
  descripcion: "",
  monto: "",
  categoria: "",
  forma_pago: "",
  tarjeta_credito_id: "",
  frecuencia: "mensual",
  dia_pago: String(new Date().getDate()),
  fecha_inicio: dateToString(new Date()),
});

export default function GastosRecurrentes({ onError, onSuccess, onGenerados }) {
  const [recurrentes, setRecurrentes] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [formasPago, setFormasPago] = useState([]);
  const [tarjetas, setTarjetas] = useState([]);
  const [form, setForm] = useState(formularioVacio);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    const [rec, cat, fp, tar] = await Promise.all([
      supabase
        .from("gastos_recurrentes")
        .select("*")
        .order("activo", { ascending: false })
        .order("descripcion"),
      supabase.from("categorias").select("nombre").order("nombre"),
      supabase.from("formas_pago").select("nombre").order("nombre"),
      supabase
        .from("tarjetas_credito")
        .select("id, nombre, ultimos_digitos")
        .eq("activa", true),
    ]);
    if (rec.error)
      onError?.("Error al cargar gastos fijos: " + rec.error.message);
    setRecurrentes(rec.data || []);
    setCategorias((cat.data || []).map((c) => c.nombre));
    setFormasPago((fp.data || []).map((f) => f.nombre));
    setTarjetas(tar.data || []);
    setCargando(false);
  }, [onError]);

  useEffect(() => {
    // Carga inicial de datos desde Supabase
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargar();
  }, [cargar]);

  const cambiar = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const generarAhora = async () => {
    const { data, error } = await supabase.rpc("generar_gastos_recurrentes");
    if (error) {
      onError?.("No se pudieron generar los gastos: " + error.message);
      return;
    }
    if (data > 0) {
      onSuccess?.(
        data === 1
          ? "Se cargó 1 gasto fijo"
          : `Se cargaron ${data} gastos fijos`,
      );
      onGenerados?.();
    }
  };

  const guardar = async (e) => {
    e.preventDefault();
    const monto = parseFloat(form.monto);
    if (!form.descripcion.trim() || !(monto > 0)) {
      onError?.("Completá la descripción y un monto válido");
      return;
    }
    if (!form.categoria || !form.forma_pago) {
      onError?.("Elegí categoría y forma de pago");
      return;
    }
    setGuardando(true);
    const { error } = await supabase.from("gastos_recurrentes").insert([
      {
        descripcion: form.descripcion.trim(),
        monto,
        categoria: form.categoria,
        forma_pago: form.forma_pago,
        tarjeta_credito_id: form.tarjeta_credito_id
          ? parseInt(form.tarjeta_credito_id)
          : null,
        frecuencia: form.frecuencia,
        dia_pago: parseInt(form.dia_pago) || null,
        fecha_inicio: form.fecha_inicio,
      },
    ]);
    setGuardando(false);
    if (error) {
      onError?.("Error al guardar: " + error.message);
      return;
    }
    onSuccess?.("Gasto fijo guardado");
    setForm(formularioVacio());
    setMostrarForm(false);
    await generarAhora();
    await cargar();
  };

  const alternarActivo = async (r) => {
    const { error } = await supabase
      .from("gastos_recurrentes")
      // Al reactivar, no cargar los meses en los que estuvo pausado
      .update(
        r.activo ? { activo: false } : { activo: true, generado_hasta: ayer() },
      )
      .eq("id", r.id);
    if (error) onError?.("Error al actualizar: " + error.message);
    else await cargar();
  };

  const eliminar = async (r) => {
    if (
      !window.confirm(
        `¿Eliminar "${r.descripcion}"? Los gastos ya cargados no se borran.`,
      )
    )
      return;
    const { error } = await supabase
      .from("gastos_recurrentes")
      .delete()
      .eq("id", r.id);
    if (error) onError?.("Error al eliminar: " + error.message);
    else await cargar();
  };

  const totalMensual = recurrentes
    .filter((r) => r.activo && r.frecuencia === "mensual")
    .reduce((s, r) => s + Number(r.monto), 0);

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-md">
        <div className="flex flex-wrap gap-3 justify-between items-center">
          <div>
            <h2 className="text-2xl font-bold text-gray-800 dark:text-white">
              Gastos fijos
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Se cargan solos en la fecha indicada. Total mensual:{" "}
              <strong>{formatearMonto(totalMensual)}</strong>
            </p>
          </div>
          {!mostrarForm && (
            <button
              onClick={() => setMostrarForm(true)}
              className="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 transition"
            >
              + Agregar
            </button>
          )}
        </div>

        {mostrarForm && (
          <form onSubmit={guardar} className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelClase}>Descripción</label>
              <input
                name="descripcion"
                value={form.descripcion}
                onChange={cambiar}
                placeholder="Ej: Internet, Netflix, cuota del club"
                className={inputClase}
                autoFocus
                required
              />
            </div>
            <div>
              <label className={labelClase}>Monto</label>
              <input
                name="monto"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                value={form.monto}
                onChange={cambiar}
                className={inputClase}
                required
              />
            </div>
            <div>
              <label className={labelClase}>Frecuencia</label>
              <select
                name="frecuencia"
                value={form.frecuencia}
                onChange={cambiar}
                className={inputClase}
              >
                <option value="mensual">Todos los meses</option>
                <option value="anual">Una vez al año</option>
              </select>
            </div>
            <div>
              <label className={labelClase}>Día del mes</label>
              <input
                name="dia_pago"
                type="number"
                inputMode="numeric"
                min="1"
                max="31"
                value={form.dia_pago}
                onChange={cambiar}
                className={inputClase}
              />
            </div>
            <div>
              <label className={labelClase}>Desde</label>
              <input
                name="fecha_inicio"
                type="date"
                value={form.fecha_inicio}
                onChange={cambiar}
                className={inputClase}
                required
              />
            </div>
            <div>
              <label className={labelClase}>Categoría</label>
              <select
                name="categoria"
                value={form.categoria}
                onChange={cambiar}
                className={inputClase}
                required
              >
                <option value="">Seleccionar</option>
                {categorias.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClase}>Forma de pago</label>
              <select
                name="forma_pago"
                value={form.forma_pago}
                onChange={cambiar}
                className={inputClase}
                required
              >
                <option value="">Seleccionar</option>
                {formasPago.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            {form.forma_pago === "Tarjeta de Crédito" &&
              tarjetas.length > 0 && (
                <div className="sm:col-span-2">
                  <label className={labelClase}>Tarjeta</label>
                  <select
                    name="tarjeta_credito_id"
                    value={form.tarjeta_credito_id}
                    onChange={cambiar}
                    className={inputClase}
                  >
                    <option value="">Sin especificar</option>
                    {tarjetas.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nombre} •••• {t.ultimos_digitos}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            <div className="sm:col-span-2 flex gap-2">
              <button
                type="submit"
                disabled={guardando}
                className="flex-1 bg-blue-600 text-white py-2 rounded-md hover:bg-blue-700 transition disabled:opacity-60"
              >
                {guardando ? "Guardando…" : "Guardar"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMostrarForm(false);
                  setForm(formularioVacio());
                }}
                className="px-4 py-2 rounded-md bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-white"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md divide-y divide-gray-100 dark:divide-gray-700">
        {cargando ? (
          <p className="p-6 text-center text-gray-500">Cargando…</p>
        ) : recurrentes.length === 0 ? (
          <p className="p-6 text-center text-gray-500 dark:text-gray-400">
            Todavía no hay gastos fijos. Agregá servicios, suscripciones o
            cuotas que pagás todos los meses.
          </p>
        ) : (
          recurrentes.map((r) => (
            <div
              key={r.id}
              className={`p-4 flex flex-wrap items-center gap-3 justify-between ${
                r.activo ? "" : "opacity-50"
              }`}
            >
              <div className="min-w-0">
                <p className="font-semibold text-gray-800 dark:text-white truncate">
                  {r.descripcion}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {r.frecuencia === "anual" ? "Anual" : "Mensual"}, día{" "}
                  {r.dia_pago || "—"} · {r.categoria} · {r.forma_pago}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-bold text-gray-800 dark:text-white">
                  {formatearMonto(r.monto)}
                </span>
                <button
                  onClick={() => alternarActivo(r)}
                  className="text-sm px-3 py-1 rounded-full border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  {r.activo ? "Pausar" : "Reactivar"}
                </button>
                <button
                  onClick={() => eliminar(r)}
                  aria-label={`Eliminar ${r.descripcion}`}
                  className="text-sm px-3 py-1 rounded-full text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30"
                >
                  Eliminar
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
