import { useSyncExternalStore } from "react";

/** Con el diálogo del navegador, o a mano desde el menú Compartir. */
export type InstallOffer = "prompt" | "share";

/**
 * Hasta cuándo no se vuelve a ofrecer en este dispositivo. Se queda al cerrar sesión
 * (ver `clear-local-data.ts`): es una preferencia, como el tema.
 */
const SNOOZE_KEY = "instalar:hasta";
const SNOOZE_MS = 90 * 24 * 60 * 60 * 1000;

/** Lo apartado en esta carga, por si el navegador no deja guardar nada. */
let snoozed = false;

const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function isSnoozed(): boolean {
  if (snoozed) return true;
  try {
    return Date.now() < Number(localStorage.getItem(SNOOZE_KEY));
  } catch {
    return false;
  }
}

/** Ya se está usando instalada, sin la barra del navegador. */
export function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

/**
 * En iPhone y iPad ningún navegador avisa ni deja instalar con un botón: se hace a
 * mano. El iPad dice que es un Mac, y lo que lo delata es la pantalla táctil.
 */
function needsShareMenu(): boolean {
  if ("onbeforeinstallprompt" in window) return false;
  const { userAgent, maxTouchPoints } = navigator;
  return (
    /iphone|ipad|ipod/i.test(userAgent) ||
    (/macintosh/i.test(userAgent) && maxTouchPoints > 1)
  );
}

function currentOffer(): InstallOffer | null {
  if (isStandalone() || isSnoozed()) return null;
  if (window.installPrompt) return "prompt";
  return needsShareMenu() ? "share" : null;
}

/**
 * Los atiende antes el script del HTML (`install-capture.ts`), que se apuntó primero:
 * aquí `window.installPrompt` ya está al día.
 */
const INSTALL_EVENTS = ["beforeinstallprompt", "appinstalled"];

function subscribe(listener: () => void) {
  listeners.add(listener);
  for (const name of INSTALL_EVENTS) window.addEventListener(name, listener);
  return () => {
    listeners.delete(listener);
    for (const name of INSTALL_EVENTS) window.removeEventListener(name, listener);
  };
}

/** Cómo se puede instalar aquí y ahora; `null` si no se puede o ya se dijo que no. */
export function useInstallOffer(): InstallOffer | null {
  return useSyncExternalStore(subscribe, currentOffer, () => null);
}

/** «Ahora no»: se vuelve a ofrecer dentro de tres meses. */
export function snoozeInstall(): void {
  snoozed = true;
  try {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS));
  } catch {
    // Sin almacenamiento se queda apartada hasta la próxima carga.
  }
  notify();
}

/**
 * Abre el diálogo del navegador. Cancelarlo es otra forma de decir «ahora no»: el
 * aviso sirve para una sola vez, así que el botón ya no haría nada.
 */
export async function install(): Promise<void> {
  const event = window.installPrompt;
  if (!event) return;
  window.installPrompt = null;
  let accepted = false;
  try {
    await event.prompt();
    accepted = (await event.userChoice).outcome === "accepted";
  } catch {
    // El navegador se ha echado atrás: se queda como si se hubiera cancelado.
  }
  if (accepted) notify();
  else snoozeInstall();
}
