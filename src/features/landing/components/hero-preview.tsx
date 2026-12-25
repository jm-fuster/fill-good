import { Bell } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { ClassicProductIcon } from "@/components/product-icon-classic";
import { cn } from "@/lib/utils";

export type PantryStatus = "ok" | "soon" | "expired";

/**
 * Fila de producto que replica el patrón real de la despensa
 * (icono + nombre + badge de semáforo). Mismos tokens que
 * `inventory-item-card.tsx`, sin interactividad: es una preview de marca.
 */
export function PantryRow({
  name,
  label,
  status,
}: {
  name: string;
  label: string;
  status: PantryStatus;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border bg-card p-3">
      <ClassicProductIcon name={name} size={28} className="shrink-0" />
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
      <Badge
        className={cn(
          "border-transparent",
          status === "expired" && "bg-destructive/15 text-destructive",
          status === "soon" && "bg-warning/15 text-warning",
          status === "ok" && "bg-success/15 text-success",
        )}
      >
        {label}
      </Badge>
    </div>
  );
}

// Datos de ejemplo (marca): 4 filas que enseñan el semáforo de caducidad.
// Los productos se eligen para que sus iconos NO compartan color (marrón, rojo,
// verde, morado): es la primera vez que se ven los iconos y lo que hay que
// demostrar es que se distinguen de un vistazo. Antes había dos filas de lácteo
// y las dos resolvían al mismo vaso de leche.
//
// Y ojo con QUÉ producto: la fila va sobre `bg-card`, que en tema claro es blanco
// puro, así que aquí no valen los iconos pálidos de Fluent. Estaban "Leche entera"
// (1,4:1 de contraste) y "Plátanos" (1,9:1), que es justo lo contrario de lo que la
// muestra quiere probar. Los cuatro de ahora pasan de 4:1 en claro y en oscuro.
// Tampoco repetir producto con EXPIRY_ROWS de `landing-bento.tsx`: las dos
// muestras se ven en la misma página.
const PANTRY_ROWS: { name: string; label: string; status: PantryStatus }[] = [
  { name: "Café molido", label: "En stock", status: "ok" },
  { name: "Fresas", label: "Caduca en 2 días", status: "soon" },
  { name: "Espinacas frescas", label: "Caducado", status: "expired" },
  { name: "Berenjenas", label: "En stock", status: "ok" },
];

/**
 * Marco de móvil (CSS) con una mini pantalla "Despensa" real. Decorativo:
 * el hero explica el producto en texto, así que el conjunto va `aria-hidden`
 * para no duplicar contenido en lectores de pantalla.
 */
export function HeroPreview() {
  return (
    <div aria-hidden className="relative mx-auto w-full max-w-[320px]">
      <div className="rounded-3xl border border-border bg-card p-2 shadow-lg lg:translate-y-4 lg:rotate-2">
        <div className="overflow-hidden rounded-2xl bg-background">
          {/* Altavoz/notch sugerido con una barra sutil. */}
          <div className="mx-auto mt-3 h-1.5 w-16 rounded-full bg-border" />
          <div className="flex items-baseline justify-between px-4 pt-4 pb-3">
            <span className="font-heading text-base font-semibold tracking-tight">
              Despensa
            </span>
            <span className="text-xs text-muted-foreground">12 productos</span>
          </div>
          <div className="space-y-2 px-3 pb-5">
            {PANTRY_ROWS.map((row) => (
              <PantryRow key={row.name} {...row} />
            ))}
          </div>
        </div>
      </div>

      {/* Notificación flotante (solo desktop): un único adorno, sin apilar más. */}
      <div className="absolute -top-4 -left-6 hidden items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 shadow-sm lg:flex">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-warning/15 text-warning">
          <Bell className="size-4" />
        </span>
        <span className="text-sm font-medium">El yogur caduca pronto</span>
      </div>
    </div>
  );
}
