"use client";

import { useEffect, useState } from "react";
import { RefreshCw, ShoppingCart } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useLocalRows } from "@/features/local-list/use-local-rows";
import { savedListPage } from "@/features/shopping-list/saved-pages";

/**
 * Qué se puede hacer sin conexión: abrir la lista, si está guardada en el móvil, y
 * «Reintentar». Al volver la red (evento `online`) la página se recarga sola.
 */
export function OfflineActions() {
  const [hasList, setHasList] = useState(false);
  const hasLocalList = (useLocalRows()?.length ?? 0) > 0;
  const listHref = hasList
    ? "/lista"
    : hasLocalList
      ? "/lista-sin-cuenta"
      : null;

  useEffect(() => {
    // Sin acceso a lo guardado (modo privado, sin https) se queda «Reintentar».
    savedListPage("/lista").then(
      (page) => setHasList(page !== undefined),
      () => {},
    );
  }, []);

  useEffect(() => {
    function onOnline() {
      window.location.reload();
    }
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  return (
    <div className="flex flex-wrap justify-center gap-2">
      {listHref ? (
        <Button asChild>
          <a href={listHref}>
            <ShoppingCart aria-hidden />
            Abrir la lista
          </a>
        </Button>
      ) : null}
      <Button
        variant={listHref ? "outline" : "default"}
        onClick={() => window.location.reload()}
      >
        <RefreshCw aria-hidden />
        Reintentar
      </Button>
    </div>
  );
}
