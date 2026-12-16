// hooks/useSesion.js
import { createContext, useContext } from "react";

export const SesionContext = createContext({
  session: null,
  cerrarSesion: () => {},
});

export function useSesion() {
  return useContext(SesionContext);
}
