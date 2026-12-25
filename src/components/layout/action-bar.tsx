import { cn } from "@/lib/utils";

/**
 * La acción principal de una pantalla, siempre a mano: «Finalizar compra», «Listo».
 *
 * En móvil va encima de la bottom nav, con fondo propio y un hueco debajo para el
 * botón de escanear, que asoma por arriba de la nav. Sin él se montaba sobre la
 * etiqueta y, siendo los dos verdes, se leían como uno. En escritorio va pegada al
 * final del contenido.
 *
 * En móvil tapa lo que tenga detrás, así que la pantalla le reserva sitio al final:
 * `pb-action-bar`, o `pb-fab-over-bar` si además lleva un FAB por encima.
 *
 * El ancho del botón lo pone la barra: sin el `min-w-0`, a 320 px un rótulo largo
 * no lo deja encoger y se sale de la pantalla.
 *
 * @param flush En una página sin bottom nav: va pegada al borde de la pantalla.
 */
export function ActionBar({
  flush = false,
  children,
}: {
  flush?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "fixed inset-x-0 z-30 border-t bg-background/95 pt-3 backdrop-blur-sm md:sticky md:inset-x-auto md:bottom-0 md:pb-3 print:hidden",
        flush ? "bottom-0 pb-safe-3" : "bottom-16 pb-safe-scan",
      )}
    >
      <div className="mx-auto flex max-w-lg items-center gap-3 px-4 *:data-[slot=button]:min-w-0 *:data-[slot=button]:flex-1 md:max-w-none md:px-0">
        {children}
      </div>
    </div>
  );
}
