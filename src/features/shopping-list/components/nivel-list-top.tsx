import Link from "next/link";
import { ArrowUpDown, Layers, List, Store } from "lucide-react";

import { JarHeader } from "@/components/layout/nivel-jar";
import { Button } from "@/components/ui/button";

/** La cabecera de la lista en Nivel: se llena con lo que se va cogiendo. */
export function NivelListTop({
  action,
  pending,
  total,
  children,
}: {
  /** Lo que va en el cuello de la jarra. */
  action?: React.ReactNode;
  /** Cuánto falta por coger. */
  pending: number;
  /** Null mientras no se sabe qué hay: la jarra sale vacía y sin contar nada. */
  total: number | null;
  children: React.ReactNode;
}) {
  if (total === null) {
    return (
      <JarHeader title="Lista" level={0}>
        {children}
      </JarHeader>
    );
  }
  const [lead, rest] =
    total === 0
      ? ["Nada", "por coger"]
      : pending === 0
        ? ["Todo", "en el carro"]
        : [
            `${pending === 1 ? "Falta" : "Faltan"} ${pending}`,
            pending < total ? `de ${total}` : "por coger",
          ];
  return (
    <JarHeader
      title="Lista"
      action={action}
      level={total > 0 ? (total - pending) / total : 0}
      reading={{ lead, rest, total }}
    >
      {children}
    </JarHeader>
  );
}

/**
 * Lo que se hace con la lista, en una fila. En el móvil, ordenar y agrupar van solo
 * con su icono para que quepan al lado de «Modo compra».
 */
export function NivelListToolbar({
  canReorder,
  grouped,
  onReorder,
  onToggleGrouped,
}: {
  canReorder: boolean;
  grouped: boolean;
  onReorder: () => void;
  onToggleGrouped: () => void;
}) {
  return (
    <div className="flex items-center gap-1 print:hidden">
      <Button asChild variant="secondary" className="mr-auto px-5">
        <Link href="/lista/compra">
          <Store aria-hidden />
          Modo compra
        </Link>
      </Button>
      {canReorder ? (
        <Button
          variant="ghost"
          onClick={onReorder}
          className="max-md:w-11 max-md:px-0"
        >
          <ArrowUpDown aria-hidden />
          <span className="max-md:sr-only">Reordenar</span>
        </Button>
      ) : null}
      <Button
        variant="ghost"
        onClick={onToggleGrouped}
        aria-pressed={grouped}
        className="max-md:w-11 max-md:px-0"
      >
        {grouped ? <List aria-hidden /> : <Layers aria-hidden />}
        <span className="max-md:sr-only">
          {grouped ? "Sin agrupar" : "Agrupar"}
        </span>
      </Button>
    </div>
  );
}
