"use client";

import { esES } from "@clerk/localizations/es-ES";
import { shadcn } from "@clerk/ui/themes";

import { clerkTexts } from "@/components/clerk-texts";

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
export const clerkLocalization = mergeTexts(esES, clerkTexts);

/** Los nuestros encima de los suyos, texto a texto: cambiar uno no quita los demás. */
function mergeTexts<T extends object>(theirs: T, ours: T): T {
  const merged = { ...theirs };
  for (const key of Object.keys(ours) as (keyof T)[]) {
    const [their, our] = [theirs[key], ours[key]];
    merged[key] =
      their && our && typeof their === "object" && typeof our === "object"
        ? mergeTexts(their, our)
        : our;
  }
  return merged;
}

/** Los 44 px de los botones y los campos de la app. */
const TOUCH_SIZE = "2.75rem";

/*
 * El fondo de los campos de la app (`bg-transparent dark:bg-input/30`). El tema de
 * Clerk los rellena con `--input` entero, y ahí el texto de ejemplo no se lee: 4,2:1
 * en oscuro y 2:1 con «Nivel».
 */
const FIELD_FILL = {
  backgroundColor: "transparent",
  ".dark &": {
    backgroundColor: "color-mix(in oklab, var(--input) 30%, transparent)",
  },
};

// La forma de vaso de Nivel no va aquí: está al final de `nivel.css`, para que no la
// coja el aspecto anterior.
export const clerkAppearance = {
  theme: shadcn,
  // El tema no lo trae, y el naranja de Clerk se queda en 2,8:1 como texto.
  variables: { colorWarning: "var(--warning)" },
  elements: {
    // Solo los que tienen cuerpo: muchos enlaces de Clerk también son botones.
    button: {
      '&:is([data-variant="solid"], [data-variant="outline"])': {
        minHeight: TOUCH_SIZE,
      },
      // Clerk escribe en blanco sobre el rojo, que en oscuro es claro: 2,2:1 con «Nivel».
      '&[data-variant="solid"][data-color="danger"]': {
        color: "var(--destructive-foreground)",
      },
    },
    input: {
      // Clerk le pone un tope de 36 px, y a un tope solo le gana un mínimo.
      minHeight: TOUCH_SIZE,
      // El borde de los campos de la app, que el de Clerk no llega a 3:1. Con el
      // selector de Clerk: sin él, gana el suyo.
      '&[data-variant="default"]': {
        borderWidth: "1px",
        borderColor: "var(--input-border)",
        ...FIELD_FILL,
        '&[aria-invalid="true"]': { borderColor: "var(--destructive)" },
      },
    },
    // Y las casillas, que además iban sin un borde que se viera y sin marcar el foco.
    checkbox: {
      '&[data-variant="default"]': {
        border: "1px solid var(--input-border)",
        "&:not(:checked)": FIELD_FILL,
        "&:checked": { borderColor: "var(--primary)" },
        "&:focus-visible": {
          borderColor: "var(--ring)",
          boxShadow:
            "0 0 0 3px color-mix(in oklab, var(--ring) 50%, transparent)",
        },
      },
    },
    // La pestaña abierta del panel de la cuenta: su verde sobre gris se queda en 4,2:1,
    // y el menú de la app tampoco la marca en verde.
    navbarButton: { "&[data-active]": { color: "var(--foreground)" } },
    // Su texto heredaba el centrado de la tarjeta: en dos líneas se separaba de ella.
    formFieldRadioLabel: { textAlign: "start" },
    // Dos que se ven pequeños y se quedan así: lo que crece es dónde responden al
    // dedo. Al ojo de la contraseña Clerk ya le suma 3 px por lado.
    formFieldInputShowPasswordButton: { minWidth: "2.375rem" },
    identityPreviewEditButton: {
      "&::after": { content: '""', position: "absolute", inset: "-0.875rem" },
    },
  },
};
