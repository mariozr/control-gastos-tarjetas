// components/auth/AuthGate.jsx
// Muestra la app solo a miembros de la familia con sesión iniciada.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../config/supabase";
import { SesionContext } from "../../hooks/useSesion";

function Pantalla({ children }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 dark:bg-gray-900 p-4">
      <div className="w-full max-w-sm bg-white dark:bg-gray-800 rounded-2xl shadow-lg p-6 space-y-4">
        <div className="text-center">
          <div className="text-4xl mb-2" aria-hidden="true">
            💳
          </div>
          <h1 className="text-xl font-bold text-gray-800 dark:text-white">
            Control de Gastos
          </h1>
        </div>
        {children}
      </div>
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState("");
  const [estado, setEstado] = useState("inicial"); // inicial | enviando | enviado | error
  const [mensajeError, setMensajeError] = useState("");

  const enviarLink = async (e) => {
    e.preventDefault();
    setEstado("enviando");
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) {
      setMensajeError(error.message);
      setEstado("error");
    } else {
      setEstado("enviado");
    }
  };

  if (estado === "enviado") {
    return (
      <Pantalla>
        <p className="text-center text-gray-700 dark:text-gray-200">
          Te enviamos un link a <strong>{email}</strong>. Abrilo desde este
          mismo dispositivo para entrar.
        </p>
        <button
          onClick={() => setEstado("inicial")}
          className="w-full text-sm text-blue-600 dark:text-blue-400 hover:underline"
        >
          Usar otro email
        </button>
      </Pantalla>
    );
  }

  return (
    <Pantalla>
      <p className="text-sm text-center text-gray-500 dark:text-gray-400">
        Ingresá tu email y te mandamos un link para entrar, sin contraseña.
      </p>
      <form onSubmit={enviarLink} className="space-y-3">
        <input
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          placeholder="tu@email.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          type="submit"
          disabled={estado === "enviando"}
          className="w-full py-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold transition"
        >
          {estado === "enviando" ? "Enviando…" : "Enviarme el link"}
        </button>
        {estado === "error" && (
          <p className="text-sm text-red-600 dark:text-red-400 text-center">
            No se pudo enviar el link: {mensajeError}
          </p>
        )}
      </form>
    </Pantalla>
  );
}

export default function AuthGate({ children }) {
  const [session, setSession] = useState(undefined); // undefined = cargando
  // Resultado de la verificación, asociado al usuario verificado
  const [verificacion, setVerificacion] = useState(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_evento, nueva) => {
      setSession(nueva);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user?.id;
  useEffect(() => {
    if (!userId) return;
    let cancelado = false;
    supabase.rpc("es_miembro_familia").then(({ data, error }) => {
      if (!cancelado) setVerificacion({ userId, ok: !error && data === true });
    });
    return () => {
      cancelado = true;
    };
  }, [userId]);

  const cerrarSesion = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const esMiembro =
    verificacion && verificacion.userId === userId ? verificacion.ok : null;

  if (session === undefined || (session && esMiembro === null)) {
    return (
      <Pantalla>
        <p className="text-center text-gray-500 dark:text-gray-400">
          Cargando…
        </p>
      </Pantalla>
    );
  }

  if (!session) return <Login />;

  if (!esMiembro) {
    return (
      <Pantalla>
        <p className="text-center text-gray-700 dark:text-gray-200">
          La cuenta <strong>{session.user.email}</strong> no está autorizada.
          Pedile al administrador que la agregue a la familia.
        </p>
        <button
          onClick={cerrarSesion}
          className="w-full py-2 rounded-lg bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-white"
        >
          Cerrar sesión
        </button>
      </Pantalla>
    );
  }

  return (
    <SesionContext.Provider value={{ session, cerrarSesion }}>
      {children}
    </SesionContext.Provider>
  );
}
