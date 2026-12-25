import { Sparkles } from "lucide-react";

import { AiWaitHint } from "@/components/ai-wait-hint";
import { Button } from "@/components/ui/button";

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
      {writing ? <AiWaitHint className={hintClassName} /> : null}
    </>
  );
}
