import { cn } from "@/lib/utils";

/**
 * Lo que se dice mientras la IA trabaja: que no hace falta esperar mirando.
 *
 * Son dos `inline-block` para que, si no caben en una línea, se parta entre las dos
 * frases y no a mitad de la segunda.
 */
export function AiWaitHint({ className }: { className?: string }) {
  return (
    <p role="status" className={cn("text-xs text-muted-foreground", className)}>
      <span className="inline-block">Suele tardar menos de medio minuto.</span>{" "}
      <span className="inline-block">
        Puedes seguir usando la app mientras tanto.
      </span>
    </p>
  );
}
