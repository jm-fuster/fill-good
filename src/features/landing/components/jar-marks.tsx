/**
 * Las marcas de la jarra, que cuenta productos. Van en su borde derecho, si sobra sitio
 * al lado del contenido, y con el color del texto. La de arriba y la del fondo sobran.
 */
export function JarMarks({ total }: { total: number }) {
  return Array.from({ length: Math.ceil(total / 2) - 1 }, (_, i) => (i + 1) * 2).map(
    (mark) => (
      <span
        key={mark}
        aria-hidden
        className="absolute right-0 hidden h-1 w-9 rounded-l-full bg-current xl:block"
        style={{ bottom: `${(mark / total) * 100}%` }}
      >
        <span className="absolute right-12 bottom-1/2 translate-y-1/2 leading-none font-bold">
          {mark}
        </span>
      </span>
    ),
  );
}
