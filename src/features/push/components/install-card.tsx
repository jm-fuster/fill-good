"use client";

import { Download, Share, SquarePlus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { install, snoozeInstall, useInstallOffer } from "../install-prompt";

/**
 * Oferta de instalar la app, al final de Hoy. Va la última a propósito: el navegador
 * avisa de que se puede cuando le parece, y ahí abajo aparecer tarde no mueve nada.
 * Sin nada que ofrecer (ya instalada, apartada, o un navegador que no sabe) no pinta.
 */
export function InstallCard() {
  const offer = useInstallOffer();
  if (!offer) return null;

  return (
    <section
      aria-labelledby="instalar-titulo"
      className="flex items-start gap-3 rounded-xl border bg-card p-3 print:hidden"
    >
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground"
      >
        <Download className="size-5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 id="instalar-titulo" className="text-sm font-medium">
            Instala Fill Good
          </h2>
          <p className="text-xs text-muted-foreground">
            {offer === "prompt"
              ? "Se abre desde su icono, a pantalla completa y con avisos más fiables."
              : "Se abre desde su icono, a pantalla completa y con avisos, que en el navegador no llegan."}
          </p>
        </div>
        {offer === "prompt" ? (
          <Button onClick={install} className="self-start">
            Instalar
          </Button>
        ) : (
          <ShareSteps />
        )}
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Ahora no"
        onClick={snoozeInstall}
      >
        <X aria-hidden className="text-muted-foreground" />
      </Button>
    </section>
  );
}

/**
 * Los pasos en iPhone y iPad. No dice dónde está Compartir, porque cambia con el
 * navegador y con la versión; el dibujo es el mismo en todos.
 */
function ShareSteps() {
  return (
    <p className="text-sm text-muted-foreground">
      En el menú del navegador, toca{" "}
      <span className="font-medium whitespace-nowrap text-foreground">
        <Share className="inline size-4 align-text-bottom" aria-hidden /> Compartir
      </span>{" "}
      y luego{" "}
      <span className="font-medium text-foreground">
        <span className="whitespace-nowrap">
          <SquarePlus className="inline size-4 align-text-bottom" aria-hidden />{" "}
          Añadir
        </span>{" "}
        a pantalla de inicio
      </span>
      .
    </p>
  );
}
