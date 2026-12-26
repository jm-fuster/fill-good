import type { Metadata } from "next";
import Link from "next/link";
import { PackageOpen } from "lucide-react";

import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "No encontrada" };

/**
 * Una dirección que no existe, o una receta que alguien de casa ha borrado. La que trae
 * Next está en inglés y no lleva a ninguna parte, que en la app instalada, sin botón de
 * atrás, obliga a cerrarla. Sale suelta o dentro del shell, según de dónde venga.
 */
export default function NotFound() {
  return (
    <div className="flex min-h-[70dvh] flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground nivel:rounded-control">
        <PackageOpen className="size-7" aria-hidden />
      </div>
      <div>
        <h1 className="font-heading text-xl font-semibold tracking-tight">
          Aquí no hay nada
        </h1>
        <p className="mt-1 max-w-xs text-sm text-muted-foreground text-pretty">
          La página no existe, o lo que había en ella ya se ha borrado.
        </p>
      </div>
      <Button asChild>
        {/* En su lugar, para que el «atrás» no traiga aquí otra vez. */}
        <Link href="/" replace>
          Ir al inicio
        </Link>
      </Button>
    </div>
  );
}
