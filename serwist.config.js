// @ts-check
import { readFileSync } from "node:fs";

import { serwist } from "@serwist/next/config";

// Modo configurador: `serwist build` se ejecuta después de `next build`
// (Turbopack no soporta el plugin webpack clásico de @serwist/next).
export default serwist({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  // Las páginas que se guardan al instalar van escritas aquí, no buscadas.
  // Serwist las busca en `.next/server/app`, y en Vercel no están ahí: Next
  // compila con un adaptador y desde la 16.4 deja las prerenderizadas en
  // `.next/server/route-cache`. Producción se quedó sin `/offline` guardada y
  // sin cobertura salía el error del navegador en su lugar. En local no se ve,
  // porque sin adaptador siguen en su sitio de siempre: para comprobarlo hay
  // que compilar con `NEXT_ADAPTER_PATH`.
  //
  // Una página que se añada tiene que ser pública en `proxy.ts`. El fetch del
  // precache no lleva `Sec-Fetch-Dest: document` ni `Accept: text/html` ni
  // `Next-Url`, así que Clerk no lo trata como petición de página: cae en su
  // rama `notFound()` y devuelve 404. Un 404 en el precache aborta la
  // instalación entera del service worker (`bad-precaching-response`), y sin
  // instalación no hay SW que controle la página: se queda mandando el
  // anterior, o ninguno.
  precachePrerendered: false,
  // La lista sin cuenta está aquí porque en el súper se abre sin cobertura, y no hay
  // sesión que avise de cuándo guardarla, como la de un hogar (`saved-pages.ts`).
  additionalPrecacheEntries: ["/offline", "/lista-sin-cuenta"].map((url) => ({
    url,
    // El HTML nombra el js y el css de su compilación, y al actualizar se van los
    // de la anterior: con cada compilación hay que bajarlo otra vez.
    revision: readFileSync(".next/BUILD_ID", "utf8").trim(),
  })),
});
