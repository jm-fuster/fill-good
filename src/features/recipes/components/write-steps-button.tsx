import { Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Pedirle a la IA los pasos que le faltan a una receta, y lo que se ve mientras los
 * escribe. Quien lo pinta pone lo demás con `useWriteSteps`.
 */
export function WriteStepsButton({
  writing,
  onWrite,
  variant = "outline",
  className,
  hintClassName,
}: {
  writing: boolean;
  onWrite: () => void;
  variant?: React.ComponentProps<typeof Button>["variant"];
  className?: string;
  hintClassName?: string;
}) {
  return (
    <>
      <Button
        type="button"
        variant={variant}
        onClick={onWrite}
        loading={writing}
        className={className}
      >
        <Sparkles aria-hidden />
        {writing ? "Escribiendo…" : "Escribir los pasos con IA"}
      </Button>
      {writing ? (
        <p
          role="status"
          className={cn("text-xs text-muted-foreground", hintClassName)}
        >
          Suele tardar menos de medio minuto. Puedes seguir usando la app mientras
          tanto.
        </p>
      ) : null}
    </>
  );
}
