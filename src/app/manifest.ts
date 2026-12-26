import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { MetadataRoute } from "next";

import { JAR } from "@/lib/look";

/**
 * La dirección de un icono, con una huella del dibujo. Sin ella, quien ya tiene la app
 * instalada se queda con el anterior: desde la versión 144, Chrome no vuelve a bajar
 * los iconos mientras el manifiesto diga lo mismo. Se calcula al compilar.
 */
function icon(file: string) {
  const drawing = readFileSync(join(process.cwd(), "public/icons", file));
  return `/icons/${file}?${createHash("sha256").update(drawing).digest("hex").slice(0, 8)}`;
}

export default function manifest(): MetadataRoute.Manifest {
  return {
    // id estable: identidad de la PWA entre despliegues (independiente de start_url).
    id: "/",
    name: "Fill Good — Compra lo justo, ahorra más",
    short_name: "Fill Good",
    description:
      "Controla tu despensa, compra solo lo que falta y ahorra: inventario, lista de la compra, escaneo de tickets, precios y menús semanales.",
    categories: ["food", "shopping", "lifestyle"],
    lang: "es",
    start_url: "/",
    display: "standalone",
    // Lo que se ve mientras arranca, con el icono en medio. Del amarillo del icono
    // quedaría más limpio, pero de noche sería un fogonazo.
    background_color: JAR,
    theme_color: JAR,
    icons: [
      {
        src: icon("icon-192.png"),
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: icon("icon-512.png"),
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: icon("icon-maskable-192.png"),
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: icon("icon-maskable-512.png"),
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Añadir a la lista",
        short_name: "Lista",
        description: "Abre tu lista de la compra",
        url: "/lista",
        icons: [{ src: icon("icon-192.png"), sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Escanear ticket",
        short_name: "Escanear",
        description: "Escanea un ticket de la compra",
        url: "/escanear",
        icons: [{ src: icon("icon-192.png"), sizes: "192x192", type: "image/png" }],
      },
    ],
    // Compartir una foto/PDF de un ticket desde la galería directa al escaneo
    // (M10b). El tipo MetadataRoute.Manifest de Next aún no incluye share_target,
    // de ahí el cast; la forma sigue la spec del Web Share Target.
    ...({
      share_target: {
        action: "/escanear/compartir",
        method: "POST",
        enctype: "multipart/form-data",
        params: {
          files: [
            {
              name: "file",
              accept: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
            },
          ],
        },
      },
    } as object),
  };
}
