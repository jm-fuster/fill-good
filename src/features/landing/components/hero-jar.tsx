"use client";

import { useState, type CSSProperties, type ReactNode } from "react";

import { JarMarks } from "./jar-marks";

export type HeroProduct = {
  name: string;
  icon: ReactNode;
  /** Si ya está en el carro al llegar. */
  taken?: boolean;
};

/**
 * La primera pantalla: la jarra de las cabeceras de la app, a lo grande. Tocar un
 * producto lo mete en el carro, que es lo que se hace con la lista en el súper, y la
 * jarra sube.
 *
 * El líquido cruza el titular y los botones. Por eso van dos veces, como la cifra de
 * `JarHeader`: `dry` con los colores de fuera y, encima, `wet` con los de dentro,
 * recortado por donde llega. El segundo no se lee ni se toca.
 */
export function HeroJar({
  products,
  dry,
  wet,
}: {
  products: HeroProduct[];
  dry: ReactNode;
  wet: ReactNode;
}) {
  const [taken, setTaken] = useState(() => products.map((p) => p.taken === true));
  const left = taken.filter((t) => !t).length;
  const level = 1 - left / products.length;

  return (
    <section
      className="group/jar relative overflow-hidden rounded-b-[40px] bg-[linear-gradient(to_top,var(--n-liquid)_calc(var(--n-level)*100%),var(--n-jar)_0)] text-on-jar transition-[--n-level] duration-800 ease-[cubic-bezier(0.3,1.1,0.5,1)] motion-safe:animate-pour lg:rounded-b-[72px]"
      style={{ "--n-level": level } as CSSProperties}
    >
      {dry}
      <JarMarks total={products.length} />
      <div
        aria-hidden
        inert
        className="absolute inset-0 text-on-liquid [clip-path:inset(calc((1-var(--n-level))*100%)_0_0_0)]"
      >
        {wet}
        <JarMarks total={products.length} />
      </div>

      <HeroList>
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="hero-lista" className="font-medium">
            Toca lo que ya llevas
          </h2>
          <p role="status" className="shrink-0 font-bold tabular-nums">
            {left > 0 ? `Faltan ${left} de ${products.length}` : "Todo en el carro"}
          </p>
        </div>
        <ul
          aria-labelledby="hero-lista"
          className="mt-3 grid grow grid-cols-3 content-around gap-1 sm:mt-4 sm:gap-2"
        >
          {products.map(({ name, icon }, i) => (
            <li key={name}>
              <label className="flex cursor-pointer flex-col items-center gap-1.5 pt-2 pb-1.5 text-center transition-transform duration-150 select-none motion-safe:active:scale-95">
                <input
                  type="checkbox"
                  checked={taken[i]}
                  onChange={() =>
                    setTaken((now) => now.map((t, n) => (n === i ? !t : t)))
                  }
                  className="peer sr-only"
                />
                <span className="rounded-lg p-1.5 peer-checked:[&>svg]:[--n-level:1]! peer-focus-visible:ring-3 peer-focus-visible:ring-ring">
                  {icon}
                </span>
                <span className="text-sm font-medium sm:text-base">{name}</span>
              </label>
            </li>
          ))}
        </ul>
      </HeroList>
    </section>
  );
}

/** Dónde va la lista: debajo del texto y, en escritorio, a su derecha. */
function HeroList({ children }: { children: ReactNode }) {
  return (
    <div className="relative z-10 mx-auto w-full max-w-lg px-4 pb-6 sm:px-6 md:max-w-3xl lg:absolute lg:inset-x-0 lg:top-16 lg:bottom-18 lg:max-w-5xl lg:pb-0 xl:max-w-6xl">
      <div className="flex flex-col rounded-xl bg-card p-4 text-card-foreground sm:p-6 lg:ml-auto lg:h-full lg:w-[25rem] xl:w-[29rem]">
        {children}
      </div>
    </div>
  );
}
