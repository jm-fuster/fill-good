"use client";

import {
  createContext,
  use,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

/** Metadatos de la lista activa para el badge de la navbar. */
export type NavListBadge = { listId: string | null; pendingCount: number };

/**
 * Nº de artículos pendientes (sin marcar) de la lista activa, para el badge de
 * la navbar (bottom nav y sidebar). El servidor da la SEMILLA, pero el badge se
 * mantiene solo:
 *
 *  · si hay delante una pantalla con la lista (`/lista`, el modo compra u Hoy),
 *    ella publica la cuenta exacta en cada toque: cero viajes al servidor;
 *  · si no, una suscripción relee SOLO la cuenta cuando algo cambia
 *    (`realtime-subscriptions.tsx`).
 *
 * Antes cualquier cambio de la lista disparaba un `router.refresh()` desde aquí,
 * y como esto vive en el shell, eso re-renderizaba en el servidor la pantalla
 * que estuvieras mirando —cualquiera— por cada toque de cualquiera de los dos
 * móviles. Era la mitad de la "sensación de lag" de la lista compartida.
 *
 * La semilla viaja como PROMESA (sin await en el shell): así el primer paint no
 * espera a esta query, y cada badge la resuelve con `use()` dentro de su
 * `Suspense`.
 */
const SeedContext = createContext<Promise<NavListBadge> | null>(null);

/** Cuenta viva del cliente; null = todavía manda la semilla del servidor. */
const CountContext = createContext<number | null>(null);

type BadgeControls = {
  /** Publica la cuenta exacta (la usa la vista de la lista montada). */
  publish: (count: number) => void;
  /**
   * Una vista de la lista se hace cargo de la cuenta mientras esté montada.
   * Devuelve la función para soltarla al desmontar.
   */
  claim: () => () => void;
  isClaimed: () => boolean;
};

const ControlsContext = createContext<BadgeControls | null>(null);

/**
 * Pendientes de la lista activa. SUSPENDE hasta que llega la semilla del
 * servidor: llámalo solo en componentes hoja envueltos en `<Suspense>` (nunca en
 * la raíz de la nav, o el shell entero esperaría al badge otra vez).
 */
export function useNavListCount(): number {
  const seed = useContext(SeedContext);
  const live = useContext(CountContext);
  // `use` sí se puede llamar dentro de un condicional (a diferencia del resto de
  // hooks), y el contexto no cambia mientras el shell vive.
  const seeded = seed ? use(seed).pendingCount : 0;
  return live ?? seeded;
}

/**
 * Para las pantallas que tienen la lista delante (la lista, el modo compra y
 * Hoy): mientras una está montada, ella es la que sabe la cuenta exacta (incluye
 * lo optimista que aún no ha confirmado el servidor), así que la publica y
 * silencia la relectura de aquí.
 */
export function usePublishListCount(count: number): void {
  const controls = useContext(ControlsContext);
  useEffect(() => controls?.claim(), [controls]);
  useEffect(() => controls?.publish(count), [controls, count]);
}

/**
 * De qué lista es la cuenta y cómo cambiarla, para la suscripción que la mantiene.
 * SUSPENDE hasta que llega la semilla.
 */
export function useNavListSource(): {
  listId: string | null;
  controls: BadgeControls | null;
} {
  const seed = useContext(SeedContext);
  const controls = useContext(ControlsContext);
  return { listId: seed ? use(seed).listId : null, controls };
}

export function NavListCountProvider({
  badge,
  children,
}: {
  badge: Promise<NavListBadge>;
  children: React.ReactNode;
}) {
  const [count, setCount] = useState<number | null>(null);
  const claims = useRef(0);

  const controls = useMemo<BadgeControls>(
    () => ({
      publish: setCount,
      claim: () => {
        claims.current += 1;
        return () => {
          claims.current -= 1;
        };
      },
      isClaimed: () => claims.current > 0,
    }),
    [],
  );

  return (
    <SeedContext.Provider value={badge}>
      <ControlsContext.Provider value={controls}>
        <CountContext.Provider value={count}>{children}</CountContext.Provider>
      </ControlsContext.Provider>
    </SeedContext.Provider>
  );
}
