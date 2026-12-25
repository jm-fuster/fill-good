import type { ComponentProps } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { StartListLabel } from "./start-list-label";

/** A la lista sin cuenta desde la portada: a empezarla o a seguir con ella. */
export function StartListButton({
  size = "lg",
  ...props
}: Pick<ComponentProps<typeof Button>, "size" | "variant" | "className">) {
  return (
    <Button asChild size={size} {...props}>
      <Link href="/lista-sin-cuenta">
        <StartListLabel />
      </Link>
    </Button>
  );
}
