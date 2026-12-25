/** `beforeinstallprompt`, que solo lanzan los navegadores con motor de Chrome. */
export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<unknown>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

declare global {
  interface Window {
    /** El aviso de que la app se puede instalar, si ha llegado y sigue sin usar. */
    installPrompt?: BeforeInstallPromptEvent | null;
  }
}

/**
 * Guarda el aviso de Chrome de que la app se puede instalar, para la tarjeta de Hoy
 * (`install-prompt.ts`). Chrome lo lanza una sola vez por carga y el botón solo
 * funciona con él en la mano.
 *
 * Va escrito en el HTML porque llega nada más cargar la página: con el procesador
 * frenado como el de un móvil corriente, uno de cada tres llegaba antes que nuestro
 * código. Y con `preventDefault`, para que no la ofrezca también el navegador por su
 * cuenta: la nuestra se puede apartar.
 */
export const INSTALL_CAPTURE_SCRIPT = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.installPrompt=e});addEventListener("appinstalled",function(){window.installPrompt=null})`;
