"use client";

import { createContext, use } from "react";

import type { Look } from "@/lib/look";

const LookContext = createContext<Look>("classic");

/** El aspecto con el que se está pintando (ver `lib/look.ts`). */
export const useLook = (): Look => use(LookContext);

/**
 * Lo pone el shell con lo que dice la cookie, así que no cambia al hidratar.
 *
 * La marca oculta es lo que mira `nivel.css`, que cambia los colores desde `<html>`:
 * los modales y los avisos se pintan fuera de este árbol y también tienen que
 * enterarse. En la portada, las legales y la lista sin cuenta no hay marca, y por
 * eso siguen como siempre.
 */
export function LookProvider({
  look,
  children,
}: {
  look: Look;
  children: React.ReactNode;
}) {
  return (
    <LookContext value={look}>
      {look === "nivel" ? <span hidden data-look="nivel" /> : null}
      {children}
    </LookContext>
  );
}
