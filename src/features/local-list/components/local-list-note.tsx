"use client";

import { useLocalRows } from "../use-local-rows";

/** Al crear el hogar, qué pasa con lo que se apuntó antes de tener cuenta. */
export function LocalListNote() {
  const count = useLocalRows()?.length ?? 0;
  if (count === 0) return null;
  return (
    <p className="mb-6 text-center text-sm text-pretty">
      {count === 1
        ? "El producto que tienes apuntado se viene contigo."
        : `Los ${count} productos que tienes apuntados se vienen contigo.`}
    </p>
  );
}
