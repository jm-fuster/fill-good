"use client";

import { useEffect, useState } from "react";
import { Check, WifiOff } from "lucide-react";

import { Fab } from "@/components/layout/fab";
import { useIconSpriteUrl } from "@/components/product-icon-sprite-warmup";
import { cn } from "@/lib/utils";
import { LIST_PAGE_MARK } from "../saved-pages";
import { useListSyncStatus } from "../sync-client";

/** Cuánto se queda «Todo enviado» antes de irse solo (ms). */
const SENT_MS = 2_500;

/**
 * Dice que no hay conexión y que lo que se marque no se pierde. Hace falta lo
 * segundo: sin cobertura la lista funciona igual, y sin decirlo parecería que
 * cada toque es en balde.
 *
 * Flota en la fila del botón «+», al otro lado, en vez de abrirse hueco arriba:
 * la cobertura va y viene dentro de la tienda, y con cada cambio la lista entera
 * se movería bajo el dedo. Al volver solo se despide si había algo por enviar.
 */
export function ListSyncNotice({
  listId,
  className,
  bottomClass,
}: {
  listId: string;
  className?: string;
  /** La misma altura que el FAB de la pantalla (ver `Fab`). */
  bottomClass: string;
}) {
  const { offline, pending } = useListSyncStatus(listId);
  const iconSprite = useIconSpriteUrl();
  // Se ha hecho algo sin conexión: hay que contar cuándo llega.
  const [owed, setOwed] = useState(false);
  if (offline && pending > 0 && !owed) setOwed(true);
  const sent = owed && !offline && pending === 0;

  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => setOwed(false), SENT_MS);
    return () => clearTimeout(timer);
  }, [sent]);

  const Icon = offline ? WifiOff : Check;
  return (
    <Fab
      className={cn(
        "h-14 items-center justify-start pr-22 md:justify-end md:pr-4 print:hidden",
        className,
      )}
      bottomClass={bottomClass}
    >
      {/* Siempre montado: un lector de pantalla solo lee lo que cambia DENTRO de
          una región que ya estaba. La marca lleva el sprite de los iconos para que
          se guarde con la página (ver `saved-pages.ts`). */}
      <div role="status" {...{ [LIST_PAGE_MARK]: iconSprite }}>
        {offline || sent ? (
          <p
            key={offline ? "sin" : "ya"}
            className="flex items-center gap-2 rounded-full border bg-popover px-3 py-2 text-xs font-medium text-popover-foreground shadow-lg animate-in fade-in duration-200"
          >
            <Icon
              className={cn(
                "size-4 shrink-0",
                offline ? "text-muted-foreground" : "text-success",
              )}
              aria-hidden
            />
            {offline ? "Sin conexión · se guarda aquí" : "Todo enviado"}
          </p>
        ) : null}
      </div>
    </Fab>
  );
}
