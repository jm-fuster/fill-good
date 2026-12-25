"use client";

import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { isStandalone } from "@/features/push/install-prompt";
import { accountUrl } from "@/lib/account-url";

/**
 * ¿Borra el navegador lo que guarda una web si se pasan unos días sin abrirla? El
 * motor de Safari sí, a los siete, y en iPhone y iPad lo llevan todos los navegadores.
 * A una app instalada no le pasa.
 * https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/
 */
const forgets = () =>
  navigator.vendor.startsWith("Apple") && !isStandalone();

const noChanges = () => () => {};

/**
 * Qué da una cuenta a quien ya está usando la lista. Sale cuando hay algo apuntado y
 * al terminar una compra, nunca antes: a quien acaba de llegar se le ha dicho que no
 * hace falta.
 *
 * Con el registro cerrado no hay nada que ofrecer, y queda solo el aviso de Safari.
 */
export function AccountOffer({
  signUpOpen,
  hasItems,
}: {
  signUpOpen: boolean;
  hasItems: boolean;
}) {
  const mayForget = useSyncExternalStore(noChanges, forgets, () => false);
  if (!signUpOpen) {
    return mayForget ? (
      <p className="mt-4 rounded-xl border p-4 text-sm text-pretty text-muted-foreground print:hidden">
        Abre la lista al menos una vez por semana: este navegador borra lo que
        guardan las webs que no visitas.
      </p>
    ) : null;
  }
  return (
    <section className="mt-4 flex flex-col gap-3 rounded-xl border p-4 print:hidden">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-medium">Lleva la lista a más móviles</h2>
        <p className="text-sm text-pretty text-muted-foreground">
          Con una cuenta gratis la veis todos en casa, cada uno en el suyo, y no se
          pierde si cambias de móvil.
          {hasItems ? " Lo que tienes apuntado se viene contigo." : null}
        </p>
        {mayForget ? (
          <p className="text-sm text-pretty text-muted-foreground">
            Mientras tanto, ábrela al menos una vez por semana: este navegador borra
            lo que guardan las webs que no visitas.
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button asChild variant="outline">
          <a href={accountUrl("/sign-up", "/lista")}>Crear cuenta gratis</a>
        </Button>
        <Button asChild variant="ghost">
          <a href={accountUrl("/sign-in", "/lista")}>Ya tengo cuenta</a>
        </Button>
      </div>
    </section>
  );
}
