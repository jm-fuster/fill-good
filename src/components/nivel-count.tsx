/** Cuántas cosas hay en una sección, en Nivel: un vasito amarillo con la cifra. */
export function NivelCount({ children }: { children: React.ReactNode }) {
  return (
    <span className="shrink-0 rounded-tag bg-liquid px-2.25 pt-px pb-0.75 text-sm leading-tight font-bold text-on-liquid">
      {children}
    </span>
  );
}
