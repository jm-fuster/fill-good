"use client";

import { type ReactNode, useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

/**
 * Llena lo que lleva dentro cuando se llega a ello. El movimiento es el que ya tienen
 * los dibujos al cambiar de nivel: aquí solo se vacían antes de que se vean.
 *
 * Lo que manda el servidor está lleno, así que sin JavaScript o con movimiento
 * reducido no cambia nada; y lo que ya está en pantalla al cargar tampoco se vacía,
 * que se notaría.
 */
export function FillOnView({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;

    el.dataset.empty = "";
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        delete el.dataset.empty;
        observer.disconnect();
      },
      { rootMargin: "0px 0px -25% 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={cn("data-empty:[&_[style*='--n-level']]:[--n-level:0]!", className)}
    >
      {children}
    </div>
  );
}
