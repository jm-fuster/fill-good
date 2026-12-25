"use client";

import {
  createContext,
  use,
  useLayoutEffect,
  useSyncExternalStore,
} from "react";

import type { Look } from "@/lib/look";

const LookContext = createContext<Look>("classic");

/** El aspecto con el que se está pintando (ver `lib/look.ts`). */
export const useLook = (): Look => use(LookContext);

const MARK_SCRIPT = `document.documentElement.dataset.look="nivel"`;
const never = () => () => {};

/**
 * Lo pone el shell con lo que dice la cookie, así que no cambia al hidratar.
 *
 * La marca que mira `nivel.css` va en `<html>`: los modales y los avisos se pintan
 * fuera de este árbol y también tienen que enterarse. En la portada, las legales y
 * la lista sin cuenta no hay marca, y por eso siguen como siempre.
 *
 * El layout raíz no puede ponerla, porque sus páginas estáticas no saben de qué
 * dispositivo son. La pone un script, para que la página llegue ya con sus colores, y
 * el efecto cuando no hay página nueva: al entrar desde la portada, al tocar el
 * interruptor y al salir de la app, que la quita.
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
    if (look !== "nivel") return;
    const root = document.documentElement;
    root.dataset.look = look;
    return () => {
      delete root.dataset.look;
    };
  }, [look]);

  return (
    <LookContext value={look}>
      {arriving && look === "nivel" ? (
        <script dangerouslySetInnerHTML={{ __html: MARK_SCRIPT }} />
      ) : null}
      {children}
    </LookContext>
  );
}
