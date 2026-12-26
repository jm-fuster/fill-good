"use client";

import {
  createContext,
  use,
  useLayoutEffect,
  useSyncExternalStore,
} from "react";

import type { Look } from "@/lib/look";

const LookContext = createContext<Look>("nivel");

/** El aspecto con el que se está pintando (ver `lib/look.ts`). */
export const useLook = (): Look => use(LookContext);

const UNMARK_SCRIPT = `delete document.documentElement.dataset.look`;
const never = () => () => {};

/**
 * Lo pone el shell con lo que dice la cookie, así que no cambia al hidratar.
 *
 * La marca que mira `nivel.css` va en `<html>` y la escribe el layout raíz: los
 * modales y los avisos se pintan fuera de este árbol y también tienen que enterarse.
 * Con el aspecto anterior hay que quitarla, y ese layout no puede, porque sus páginas
 * estáticas no saben de qué dispositivo son. La quita un script, para que la página
 * llegue ya con sus colores, y el efecto cuando no hay página nueva: al entrar desde la
 * portada, al tocar el interruptor y al salir de la app, que la devuelve.
 */
export function LookProvider({
  look,
  children,
}: {
  look: Look;
  children: React.ReactNode;
}) {
  // Solo en la página que llega del servidor: los scripts que crea React en el
  // navegador no se ejecutan, y en desarrollo lo avisa.
  const arriving = useSyncExternalStore(
    never,
    () => false,
    () => true,
  );

  useLayoutEffect(() => {
    if (look === "nivel") return;
    const root = document.documentElement;
    delete root.dataset.look;
    return () => {
      root.dataset.look = "nivel";
    };
  }, [look]);

  return (
    <LookContext value={look}>
      {arriving && look === "classic" ? (
        <script dangerouslySetInnerHTML={{ __html: UNMARK_SCRIPT }} />
      ) : null}
      {children}
    </LookContext>
  );
}
