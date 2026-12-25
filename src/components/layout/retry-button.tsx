"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";

/**
 * «Reintentar» en una página que ha cargado, pero sin algo suyo. No puede ser un
 * enlace a la propia página: Next la tiene guardada medio minuto (`staleTimes`) y
 * volvía a pintar la que falló, así que el botón no hacía nada.
 */
export function RetryButton({
  variant,
}: Pick<React.ComponentProps<typeof Button>, "variant">) {
  const router = useRouter();
  const [retrying, startRetrying] = useTransition();
  return (
    <Button
      variant={variant}
      loading={retrying}
      onClick={() => startRetrying(() => router.refresh())}
    >
      Reintentar
    </Button>
  );
}
