"use client";

import { Copy, Send } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { usePersistedFlag } from "@/hooks/use-persisted-flag";
import { cn } from "@/lib/utils";
import { LIST_TITLE, listAsText } from "../list-text";
import type { ListItem } from "../queries";
import { GROUPED_KEY } from "../storage-keys";

/**
 * Manda por escrito lo que falta por comprar a quien no tiene la app. Dice «Enviar» y
 * no «Compartir» porque compartir la lista es otra cosa: verla a la vez desde varios
 * móviles. Esto es una copia, y lo que cambie después no le llega.
 *
 * En el móvil abre el menú de compartir, donde están WhatsApp y sus chats. En un
 * ordenador la copia: allí ese menú no suele tenerlos, y lo que hay es un WhatsApp Web
 * en el que pegarla. El rótulo de cada uno lo elige el CSS, para que el botón llegue
 * ya con el suyo y no cambie de ancho al hidratar.
 */
export function SendListButton({
  pending,
  chainOrder,
  className,
}: {
  /** Lo que falta por coger. Sin nada, no sale. */
  pending: ListItem[];
  /** Orden de pasillos de la tienda elegida, si tiene uno propio. */
  chainOrder?: Record<string, number>;
  className?: string;
}) {
  // Como en el modo compra: por pasillos mientras nadie haya dicho otra cosa.
  const [grouped] = usePersistedFlag(GROUPED_KEY, true);
  if (pending.length === 0) return null;

  async function send() {
    const text = listAsText(pending, { grouped, chainOrder });
    if ("share" in navigator && matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title: LIST_TITLE, text });
        return;
      } catch (error) {
        // Cerrar el menú sin elegir a nadie no es un fallo.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Lista copiada", {
        description: "Pégala en WhatsApp o donde quieras.",
      });
    } catch {
      toast.error("No se ha podido copiar la lista.");
    }
  }

  return (
    <Button
      variant="outline"
      onClick={send}
      className={cn("print:hidden", className)}
    >
      <Copy aria-hidden className="pointer-coarse:hidden" />
      <Send aria-hidden className="hidden pointer-coarse:block" />
      {/* En los móviles más estrechos no caben el botón y el título. En Nivel sí, que
          allí es solo «Lista». */}
      <span className="max-[22rem]:sr-only nivel:not-sr-only">
        <span className="pointer-coarse:hidden">Copiar</span>
        <span className="hidden pointer-coarse:inline">Enviar</span>
        <span className="pointer-coarse:sr-only"> la lista</span>
      </span>
    </Button>
  );
}
