"use client";

import { esES } from "@clerk/localizations/es-ES";
import { shadcn } from "@clerk/ui/themes";

/*
 * Idioma y tema de Clerk, en un módulo de CLIENTE a propósito.
 *
 * El layout raíz es un Server Component, y todo objeto que le pasa a
 * `ClerkProvider` viaja serializado en el payload RSC: con `esES` escrito ahí,
 * cada documento llevaba incrustados ~80 KB de traducciones (en `/offline`,
 * que casi no pinta nada, eran el 75 % del HTML), y cada `router.refresh()` o
 * Server Action que revalida —las dos vuelven a pedir también los layouts
 * compartidos, el raíz incluido— los volvía a mandar. Exportados desde
 * aquí, el servidor solo ve una referencia de cliente: el payload lleva el id
 * del módulo y el objeto llega con el JS del layout, que el service worker
 * guarda y el navegador no vuelve a descargar.
 *
 * Por eso el layout no puede LEER estos valores (en el servidor son una
 * referencia, no el objeto): solo pasarlos tal cual a `ClerkProvider`.
 */
export const clerkLocalization = {
  ...esES,
  /*
   * Lo que se lee con el registro cerrado. La traducción de Clerk le decía «Te has
   * unido a la lista de espera» a quien acababa de llegar, y llamaba «Contáctanos para
   * más información» al enlace de iniciar sesión.
   */
  signUp: {
    ...esES.signUp,
    restrictedAccess: {
      ...esES.signUp?.restrictedAccess,
      title: "Registro cerrado",
      subtitle: "Por ahora no se pueden crear cuentas nuevas.",
      subtitleWaitlist:
        "Por ahora no se pueden crear cuentas nuevas. Si quieres una, apúntate a la lista de espera.",
      blockButton__joinWaitlist: "Ir a la lista de espera",
      actionText: "¿Ya tienes cuenta?",
      actionLink: "Iniciar sesión",
    },
  },
  signIn: {
    ...esES.signIn,
    start: {
      ...esES.signIn?.start,
      actionText__join_waitlist: "¿No tienes cuenta?",
      actionLink__join_waitlist: "Lista de espera",
    },
  },
  /*
   * Y la de `/lista-de-espera`, donde la traducción ponía «¡Únete a la lista de
   * espera!» en el enlace de iniciar sesión.
   */
  waitlist: {
    start: {
      title: "Lista de espera",
      subtitle:
        "Por ahora no se pueden crear cuentas nuevas. Deja tu correo y te avisamos cuando puedas crear la tuya.",
      formButton: "Avísame",
      actionText: "¿Ya tienes cuenta?",
      actionLink: "Iniciar sesión",
    },
    success: {
      ...esES.waitlist?.success,
      title: "Ya estás en la lista de espera",
      subtitle: "Te escribiremos cuando puedas crear tu cuenta.",
    },
  },
  formFieldInputPlaceholder__emailAddress: "Escribe tu correo",
  // Sale en el aviso del navegador con un correo mal escrito, y Clerk no lo traduce.
  formFieldInput__emailAddress_format: "Ejemplo: nombre@correo.com",
};

export const clerkAppearance = {
  theme: shadcn,
  elements: {
    // El borde de los campos de la app, que el de Clerk no llega a 3:1. Con el
    // selector de Clerk: sin él, gana el suyo.
    input: {
      '&[data-variant="default"]': {
        borderWidth: "1px",
        borderColor: "var(--input-border)",
        '&[aria-invalid="true"]': { borderColor: "var(--destructive)" },
      },
    },
  },
};
