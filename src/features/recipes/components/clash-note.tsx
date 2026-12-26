import { TriangleAlert } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Que un plato lleva algo que no se come en casa, en una línea bajo su nombre. El texto lo
 * escribe el servidor (`avoided.ts`), que el diccionario de alimentos no baja al navegador.
 */
export function ClashNote({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  return (
    <span
      className={cn("flex items-start gap-1 text-xs text-warning", className)}
    >
      <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0">{text}</span>
    </span>
  );
}
