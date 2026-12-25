"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";

import { refreshVisitedPagesAction } from "../actions";
import type { PendingChange } from "../outbox";
import { SAVE_LIST_PAGES, type SaveListPagesMessage } from "../saved-pages";
import { listSync } from "../sync-client";

/**
 * Lo que se deja quieta una pantalla antes de pedir que se guarde la lista. Al
 * volver a la app hay que darle tiempo a Clerk a renovar la sesión, que caduca al
 * minuto; al cargar, a que termine lo que la pantalla sí necesita.
 */
const SAVE_DELAY_MS = 5_000;

/**
 * Se ocupa de que la lista funcione sin cobertura se esté en la pantalla que se
 * esté: antes, que haya una guardada en el móvil para poder abrirla; después, que
 * lo apuntado llegue al servidor. Va en el shell y no en `/lista` porque ni la
 * víspera se entra siempre en ella ni la cobertura vuelve dentro: vuelve en la
 * caja, en la calle, o al abrir la app en casa.
 *
 * No pinta nada. «Sin conexión» lo dice `ListSyncNotice`, donde se está usando la
 * lista; aquí solo se cuenta lo que ha acabado distinto de como se dejó.
 */
export function ListSyncAgent({ householdId }: { householdId: string }) {
  const pathname = usePathname();
  // Las pantallas que la enseñan se mantienen al día ellas solas.
  const inList = pathname.startsWith("/lista") || pathname === "/hoy";
  const place = useRef(inList);
  /** Las páginas que Next recuerda en este móvil son de antes de lo enviado. */
  const stale = useRef(false);

  useEffect(() => {
    place.current = inList;
    if (!inList) refreshVisited(stale);
  }, [inList]);

  useEffect(
    () =>
      listSync.onNews(({ confirmed, merged, gone, lost }) => {
        if (confirmed.length > 0 || merged.length > 0) {
          stale.current = true;
          if (!place.current) refreshVisited(stale);
        }
        // Haber recolocado algo que ya no está no le importa a nadie.
        const missed = gone.filter(
          (c) => c.checked !== undefined || c.quantity !== undefined,
        );
        if (missed.length > 0) toast.info(goneText(missed));
        if (lost.length > 0) toast.error(lostText(lost));
      }),
    [],
  );

  useEffect(() => {
    const check = () => {
      if (navigator.onLine) listSync.wake();
      else listSync.lostConnection();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") check();
      else listSync.hurryAll();
    };
    // Y al arrancar: lo que quedó sin enviar la última vez.
    check();
    window.addEventListener("online", check);
    window.addEventListener("offline", check);
    window.addEventListener("pagehide", listSync.hurryAll);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", check);
      window.removeEventListener("offline", check);
      window.removeEventListener("pagehide", listSync.hurryAll);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Se pide en cada pantalla porque pedirlo no cuesta nada: el service worker solo
  // descarga lo que falta o se ha quedado viejo (ver `saved-pages.ts`).
  useEffect(() => {
    // Sin https no existe, y sin service worker no habría quien las sirviera.
    const { serviceWorker } = navigator;
    if (!serviceWorker) return;
    let timer: ReturnType<typeof setTimeout>;
    const saveSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (document.visibilityState !== "visible" || !navigator.onLine) return;
        const message: SaveListPagesMessage = {
          type: SAVE_LIST_PAGES,
          householdId,
        };
        serviceWorker.controller?.postMessage(message);
      }, SAVE_DELAY_MS);
    };
    saveSoon();
    // La primera vez el service worker llega después que la página; y recién
    // actualizada la app, el que tiene los archivos de esta versión es el nuevo.
    serviceWorker.addEventListener("controllerchange", saveSoon);
    document.addEventListener("visibilitychange", saveSoon);
    return () => {
      clearTimeout(timer);
      serviceWorker.removeEventListener("controllerchange", saveSoon);
      document.removeEventListener("visibilitychange", saveSoon);
    };
  }, [householdId, pathname]);

  return null;
}

/**
 * La lista ya no se guarda con Server Actions, que de paso vaciaban lo que Next
 * recuerda durante medio minuto: sin esto, al volver al inventario un producto
 * recién apuntado seguiría ofreciendo «Añadir a la lista». Se hace una vez, al
 * salir, y no con cada toque.
 */
function refreshVisited(stale: React.RefObject<boolean>) {
  if (!stale.current || !navigator.onLine) return;
  stale.current = false;
  refreshVisitedPagesAction().catch(() => {});
}

function goneText(changes: PendingChange[]): string {
  return changes.length === 1
    ? `«${changes[0].name}» ya no está en la lista`
    : `${changes.length} productos ya no estaban en la lista`;
}

function lostText(changes: PendingChange[]): string {
  return changes.length === 1
    ? `No se pudo guardar «${changes[0].name}»`
    : `No se pudieron guardar ${changes.length} cambios de la lista`;
}
