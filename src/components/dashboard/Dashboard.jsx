// components/dashboard/Dashboard.jsx
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../config/supabase";
import Sidebar from "./Sidebar";
import Header from "./Header";
import MobileNav from "./MobileNav";
import FormularioGasto from "../FormularioGasto";
import FormularioTarjetaCredito from "../FormularioTarjetaCredito"; // ✅ Agregar esta importación
import GraficosEstadisticos from "../GraficosEstadisticos";
import ListaGastos from "../ListaGastos";
import CuotasPendientes from "../CuotasPendientes";
import ResumenCreditos from "../ResumenCreditos";
import ResumenTarjetas from "../ResumenTarjetas";
import GastosRecurrentes from "../GastosRecurrentes";

const menuItems = [
  {
    id: "nuevo-gasto",
    nombre: "Nuevo Gasto",
    icon: "💰",
    description: "Registrar un nuevo gasto",
  },
  {
    id: "estadisticas",
    nombre: "Estadísticas",
    icon: "📊",
    description: "Gráficos y análisis",
  },
  {
    id: "gastos",
    nombre: "Gastos",
    icon: "📋",
    description: "Lista de todos los gastos",
  },
  {
    id: "cuotas-pendientes",
    nombre: "Cuotas Pendientes",
    icon: "⏰",
    description: "Próximos vencimientos",
  },
  {
    id: "compras-credito",
    nombre: "Compras a Crédito",
    icon: "🏦",
    description: "Compras activas en cuotas",
  },
  {
    id: "gastos-fijos",
    nombre: "Gastos Fijos",
    icon: "🔁",
    description: "Servicios y suscripciones automáticas",
  },
  {
    id: "mis-tarjetas",
    nombre: "Mis Tarjetas",
    icon: "💳",
    description: "Gestionar tarjetas de crédito",
  },
];

export default function Dashboard({
  onError,
  onSuccess,
  showToast,
  toast,
  hideToast,
}) {
  // Permite abrir una sección directa desde el acceso rápido de la app instalada
  const [seccionActual, setSeccionActual] = useState(() => {
    const pedida = new URLSearchParams(window.location.search).get("seccion");
    return menuItems.some((item) => item.id === pedida)
      ? pedida
      : "nuevo-gasto";
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  // Estados para las categorías y formas de pago
  const [categorias, setCategorias] = useState([]);
  const [formasPago, setFormasPago] = useState([]);

  const handleRefresh = () => {
    setRefreshKey((prev) => prev + 1);
  };

  // Al abrir la app, cargar los gastos fijos que vencieron desde la última vez
  const recurrentesGenerados = useRef(false);
  useEffect(() => {
    if (recurrentesGenerados.current) return;
    recurrentesGenerados.current = true;
    supabase.rpc("generar_gastos_recurrentes").then(({ data, error }) => {
      if (error || !data) return; // Si la migración 002 no está aplicada, no hace nada
      onSuccess?.(
        data === 1
          ? "Se cargó 1 gasto fijo automáticamente"
          : `Se cargaron ${data} gastos fijos automáticamente`,
      );
      setRefreshKey((prev) => prev + 1);
    });

    // Avisar si hay transferencias de Mercado Pago importadas sin revisar
    supabase
      .from("gastos")
      .select("id", { count: "exact", head: true })
      .eq("revisar", true)
      .then(({ count, error }) => {
        if (error || !count) return; // Si la migración 003 no está aplicada, no hace nada
        onSuccess?.(
          count === 1
            ? "Hay 1 transferencia de Mercado Pago para revisar en Lista de Gastos"
            : `Hay ${count} transferencias de Mercado Pago para revisar en Lista de Gastos`,
        );
      });
  }, [onSuccess]);

  const renderSeccion = () => {
    switch (seccionActual) {
      case "nuevo-gasto":
        return (
          <div className="space-y-6">
            <FormularioGasto
              key="formulario-simple"
              onGastoAgregado={handleRefresh}
              onError={onError}
              onSuccess={onSuccess}
            />
            {/*             <FormularioTarjetaCredito
              key="formulario-credito"
              categorias={categorias}
              formasPago={formasPago}
              onGastoAgregado={handleRefresh}
              onError={onError}
              onSuccess={onSuccess}
            /> */}
          </div>
        );

      case "estadisticas":
        return <GraficosEstadisticos key={refreshKey} onError={onError} />;

      case "gastos":
        return (
          <ListaGastos
            key={refreshKey}
            onGastoEliminado={handleRefresh}
            onGastoEditado={handleRefresh}
            onError={onError}
          />
        );

      case "cuotas-pendientes":
        return <CuotasPendientes key={refreshKey} onError={onError} />;

      case "compras-credito":
        return <ResumenCreditos key={refreshKey} />;

      case "gastos-fijos":
        return (
          <GastosRecurrentes
            key={refreshKey}
            onError={onError}
            onSuccess={onSuccess}
          />
        );

      case "mis-tarjetas":
        return <ResumenTarjetas key={refreshKey} />;

      default:
        return (
          <div className="space-y-6">
            <FormularioGasto
              onGastoAgregado={handleRefresh}
              onError={onError}
              onSuccess={onSuccess}
            />
            {/*       <FormularioTarjetaCredito
              categorias={categorias}
              formasPago={formasPago}
              onGastoAgregado={handleRefresh}
              onError={onError}
              onSuccess={onSuccess}
            /> */}
          </div>
        );
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-gray-900">
      <Sidebar
        seccionActual={seccionActual}
        onChangeSeccion={setSeccionActual}
        menuItems={menuItems}
      />

      <div className="md:ml-64 transition-all duration-300">
        <Header
          seccionActual={seccionActual}
          onToggleMobileMenu={() => setMobileMenuOpen(true)}
          menuItems={menuItems}
        />

        <main className="p-4 md:p-6">
          <div className="max-w-7xl mx-auto">{renderSeccion()}</div>
        </main>
      </div>

      <MobileNav
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        seccionActual={seccionActual}
        onChangeSeccion={setSeccionActual}
        menuItems={menuItems}
      />

      {/* Toast Notifications */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50">
          {/* Aquí va tu componente Toast */}
        </div>
      )}
    </div>
  );
}
