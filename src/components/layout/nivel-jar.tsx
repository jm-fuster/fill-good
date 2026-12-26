/**
 * Las marcas de la jarra: cifras redondas y cuatro como mucho. La del borde no se
 * pone, que ya lo dice la frase.
 */
function marksUpTo(total: number): number[] {
  const step =
    [1, 2, 5, 10, 20, 50, 100, 200, 500].find((s) => total / s <= 4) ?? 1000;
  return Array.from(
    { length: Math.ceil(total / step) - 1 },
    (_, i) => (i + 1) * step,
  );
}

/**
 * A qué altura va la cifra de una marca: a la de su raya, salvo que el líquido la
 * vaya a cortar por la mitad. Entonces se aparta lo justo, hacia arriba si acaba de
 * llegar a ella y hacia abajo si la ha pasado. Se cuenta con la jarra del móvil, que
 * mide 96 px y es la más baja.
 */
function markBottom(mark: number, level: number) {
  const over = level - mark;
  if (Math.abs(over) > 0.08) return `calc(${mark * 100}% + 1px)`;
  return `calc(${level * 100}% ${over > 0 ? "-" : "+"} 8px)`;
}

type Reading = {
  /** Lo que se lee de un vistazo: «113», «Faltan 11». */
  lead: string;
  /** El resto de la frase: «de 126 en casa». */
  rest: string;
  /** Hasta dónde llega la jarra, para poner las marcas. */
  total: number;
};

/**
 * A qué altura va la cifra. Si cabe dentro del líquido, abajo; si no, encima de él y
 * sube con él, que cortada por la mitad se lee mal.
 */
const readingBottom = (level: number) =>
  level > 0.06 && level < 0.5 ? `calc(${level * 100}% + 12px)` : "18px";

/** La cifra y las marcas. Van dos veces, una por color (ver `JarHeader`). */
function JarReading({ lead, rest, total, level }: Reading & { level: number }) {
  return (
    <>
      <p
        className="absolute left-5.5 leading-none font-medium transition-[bottom] duration-600 ease-[cubic-bezier(0.3,1.1,0.5,1)]"
        style={{ bottom: readingBottom(level) }}
      >
        <span className="text-[26px] font-bold tracking-[-0.02em]">{lead}</span>{" "}
        {rest}
      </p>
      {marksUpTo(total).map((mark) => (
        <span
          key={mark}
          aria-hidden
          className="text-xs leading-none font-semibold print:hidden"
        >
          <span
            className="absolute right-7.5 translate-y-1/2 transition-[bottom] duration-600 ease-[cubic-bezier(0.3,1.1,0.5,1)]"
            style={{ bottom: markBottom(mark / total, level) }}
          >
            {mark}
          </span>
          <span
            className="absolute right-0 h-0.75 w-5.5 rounded-l-full bg-current"
            style={{ bottom: `${(mark / total) * 100}%` }}
          />
        </span>
      ))}
    </>
  );
}

/**
 * La cabecera de Inventario y de Lista en Nivel: una jarra medidora llena hasta
 * donde diga `level`. El título va en el cuello, por encima de la última marca, para
 * que el líquido no lo cruce nunca.
 *
 * Al subir o bajar, el líquido cruza la cifra y las marcas. Por eso van dos veces: en
 * blanco y, encima, en oscuro, recortadas por donde llega. Cada mitad de la letra
 * lleva así el color que se lee sobre su fondo.
 *
 * En el móvil cuelga del borde de la pantalla y en escritorio, o con un aviso encima,
 * es una tarjeta; lo que cambia de una a otra está en `nivel.css`. Los hijos son lo
 * que va debajo o, si hay sitio, a su derecha, y entonces la jarra crece hasta donde
 * lleguen ellos.
 */
export function JarHeader({
  title,
  action,
  level,
  reading,
  children,
}: {
  title: string;
  /** Lo que va en el cuello, a la derecha del título. */
  action?: React.ReactNode;
  /** Lo llena que está, de 0 a 1. Sin él es solo el cuello, con el título. */
  level?: number;
  /** Sin ella sale vacía y sin marcas, que es como se pinta mientras carga. */
  reading?: Reading;
  children?: React.ReactNode;
}) {
  return (
    <div
      data-slot="jar"
      className="relative flex flex-col gap-4 xl:grid xl:grid-cols-[24rem_minmax(0,1fr)] xl:gap-8 xl:[&>:not(header)]:self-end"
    >
      <header className="-mx-(--n-hang) -mt-(--n-hang) flex flex-col text-on-jar [clip-path:inset(0_round_var(--n-round-jar))] print:text-foreground">
        <div className="flex h-[calc(4.25rem+var(--n-notch))] shrink-0 items-center justify-between gap-3 bg-jar pt-(--n-notch) pr-3 pl-5.5 print:bg-transparent">
          <h1 className="font-heading text-[38px] leading-none font-bold tracking-[-0.02em]">
            {title}
          </h1>
          {action}
        </div>
        {level === undefined ? null : (
          // El líquido y la jarra son un solo fondo: en dos capas asomaba un filo
          // berenjena por las esquinas del amarillo.
          <div
            className="relative min-h-24 flex-1 bg-[linear-gradient(to_top,var(--n-liquid)_calc(var(--n-level)*100%),var(--n-jar)_0)] transition-[--n-level] duration-600 ease-[cubic-bezier(0.3,1.1,0.5,1)] print:bg-none"
            style={{ "--n-level": level } as React.CSSProperties}
          >
            {reading ? (
              <>
                <JarReading {...reading} level={level} />
                <div
                  aria-hidden
                  className="absolute inset-0 text-on-liquid [clip-path:inset(calc((1-var(--n-level))*100%)_0_0_0)] print:hidden"
                >
                  <JarReading {...reading} level={level} />
                </div>
              </>
            ) : null}
          </div>
        )}
      </header>
      {children}
    </div>
  );
}

/**
 * Los botones de la cabecera: en el móvil, en el cuello de la jarra; en escritorio,
 * donde se pongan.
 */
export function JarActions({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-slot="jar-actions"
      className="absolute top-[calc(var(--n-notch)-var(--n-hang)+0.75rem)] right-[calc(0.75rem-var(--n-hang))] flex items-center gap-2 md:static"
    >
      {children}
    </div>
  );
}
