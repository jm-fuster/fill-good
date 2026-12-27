"use client";

import dynamic from "next/dynamic";

const Nothing = () => null;

/**
 * Las suscripciones del shell, aparte: van en todas las pantallas y no pintan nada,
 * así que no tienen por qué pesar en el JS que espera cada una. No se nota: hasta que
 * no llegan supabase-js y la sesión de Clerk tampoco pueden empezar.
 *
 * Si ese trozo no se puede descargar, la app sigue igual, sin lo del otro móvil en el
 * momento. Dejar que falle se llevaría por delante la pantalla entera.
 */
export const RealtimeBridge = dynamic(
  () =>
    import("./realtime-subscriptions").then(
      (m) => m.RealtimeSubscriptions,
      () => Nothing,
    ),
  { ssr: false },
);
