import { useRef } from "react";
import { ExternalLink, LoaderCircle, RotateCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { linkHost } from "../recipe-link";
import type { LinkFailure, RecipeLink } from "../use-recipe-link";

const COPY_IT = "Abre la página, copia los ingredientes y los pasos y pégalos aquí.";

function reasonFor(failure: LinkFailure, host: string): string {
  switch (failure) {
    case "invalid":
      return "Ese enlace no se puede abrir desde la app.";
    case "missing":
      return `Esa página ya no está en ${host}.`;
    case "refused":
      return `${host} no deja que la app lea sus recetas. ${COPY_IT}`;
    case "unreachable":
      return `${host} no contesta. Prueba otra vez dentro de un rato.`;
    case "not-a-page":
      return "Ese enlace no lleva a una página web, y la app no puede leerlo.";
    case "no-recipe":
      return `En esa página de ${host} no se ha encontrado la receta. ${COPY_IT}`;
    case "offline":
      return "No se ha podido leer el enlace. Comprueba tu conexión y prueba otra vez.";
  }
}

/** Cómo va la lectura de un enlace pegado, al lado de donde se ha pegado. */
export function LinkNotice({
  link,
  onRetry,
}: {
  link: RecipeLink | null;
  onRetry: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const host = link ? linkHost(link.url) : "";
  const failure = link?.failure;
  return (
    // Está siempre, que es como un lector de pantalla se entera de lo que aparece dentro.
    // Vacío va fuera del flujo, para no dejar su hueco.
    <div
      ref={ref}
      role="status"
      tabIndex={-1}
      className="outline-none empty:absolute"
    >
      {link && !failure ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin" />
          <span className="min-w-0 break-words">Leyendo la receta de {host}…</span>
        </p>
      ) : null}
      {link && failure ? (
        <div className="flex flex-col gap-2 rounded-xl border border-warning/40 bg-warning/15 p-3">
          <p className="text-sm break-words text-warning">{reasonFor(failure, host)}</p>
          <div className="flex flex-wrap gap-2 empty:hidden">
            {failure === "unreachable" || failure === "offline" ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  // El botón se va, y con él el foco.
                  ref.current?.focus({ preventScroll: true });
                  onRetry();
                }}
                className="bg-background"
              >
                <RotateCw aria-hidden />
                Probar otra vez
              </Button>
            ) : null}
            {failure !== "invalid" && failure !== "offline" ? (
              <Button asChild variant="outline" className="bg-background">
                <a href={link.url} target="_blank" rel="noreferrer">
                  <ExternalLink aria-hidden />
                  Abrir la página
                </a>
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
