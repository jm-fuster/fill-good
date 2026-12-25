"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { useLocalRows } from "../use-local-rows";

/** A la lista sin cuenta desde la portada: a empezarla o a seguir con ella. */
export function StartListButton({ className }: { className?: string }) {
  const started = (useLocalRows()?.length ?? 0) > 0;
  return (
    <Button asChild size="lg" className={className}>
      <Link href="/lista-sin-cuenta">
        {started ? "Seguir con mi lista" : "Empezar mi lista"}
      </Link>
    </Button>
  );
}
