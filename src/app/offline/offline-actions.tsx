"use client";

import { useEffect, useState } from "react";
import { RefreshCw, ShoppingCart } from "lucide-react";

import { Button } from "@/components/ui/button";
import { savedListPage } from "@/features/shopping-list/saved-pages";

/**
 * Qué se puede hacer sin conexión: abrir la lista, si está guardada en el móvil, y
 * «Reintentar». Al volver la red (evento `online`) la página se recarga sola.
 */
export function OfflineActions() {
  const [hasList, setHasList] = useState(false);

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
      {hasList ? (
        <Button asChild>
          <a href="/lista">
            <ShoppingCart aria-hidden />
            Abrir la lista
          </a>
        </Button>
      ) : null}
      <Button
        variant={hasList ? "outline" : "default"}
        onClick={() => window.location.reload()}
      >
        <RefreshCw aria-hidden />
        Reintentar
      </Button>
    </div>
  );
}
