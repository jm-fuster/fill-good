/**
 * Saca del logo todos los iconos de la app: el del móvil, el de la pestaña, el de las
 * notificaciones y los de la skill de Alexa, que se suben a mano a su consola.
 *
 *   node scripts/gen-brand.mjs
 *
 * El original es `public/brand/fillgood-logo.svg`, la F del nombre sobre el líquido.
 * Tiene que ser la misma de `nivel-logo.tsx`: con dos distintas, el icono y el nombre
 * parecen de dos marcas. Si alguien cambia solo una, esto falla.
 *
 * Cada sitio la recorta a su manera, así que no vale un solo archivo:
 *
 * - iOS le redondea las esquinas él, y Android además puede dejarlo en un círculo
 *   (`maskable`), que es como sale siempre el de Alexa. A los tres se les da el fondo
 *   entero, y en los dos últimos la F va más pequeña para que ese círculo no la corte.
 * - En la pestaña mide 16 px, y ahí la F del logo cae entre dos píxeles y sale borrosa.
 *   Lleva un dibujo suyo, cuadrado con esos 16 px.
 * - Android pinta el de las notificaciones de un solo color: solo cuenta lo que no es
 *   transparente. Con el icono normal salía un cuadrado blanco.
 *
 * `sharp` no está en `package.json` porque ya viene con Next. La imagen que sale al
 * compartir un enlace (`src/app/opengraph-image.png`) no se hace aquí: lleva texto.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (file) => path.join(root, file);

const logo = readFileSync(at("public/brand/fillgood-logo.svg"), "utf8");
const ground = logo.match(/<rect[^>]* fill="(#[0-9a-f]{6})"/)?.[1];
const letter = logo.match(/<g [\s\S]*<\/g>/)?.[0];
const [, outline, ink] = letter?.match(/<path d="([^"]+)" fill="(#[0-9a-f]{6})"/) ?? [];
if (!ground || !outline) {
  throw new Error("El logo ha cambiado de forma: aquí se espera un <rect> y un <g> con la F.");
}
if (!readFileSync(at("src/components/layout/nivel-logo.tsx"), "utf8").includes(outline)) {
  throw new Error("La F del icono ya no es la del nombre (nivel-logo.tsx).");
}

/** El fondo entero, sin redondear, con la F a la escala que se diga. */
const fullBleed = (scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">` +
  `<rect width="100" height="100" fill="${ground}"/>` +
  `<g transform="translate(50 50) scale(${scale}) translate(-50 -50)">${letter}</g></svg>`;

// La de la pestaña, en un lienzo de 16 para que el palo, los dos brazos y el aire que
// los separa caigan en píxeles enteros.
const small =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">` +
  `<rect width="16" height="16" rx="3.6" fill="${ground}"/>` +
  `<path d="M5 2H12V2.6A2.4 2.4 0 0 1 9.6 5H8V7H11V7.6A2.4 2.4 0 0 1 8.6 10H8V12.5A1.5 1.5 0 0 1 5 12.5Z" fill="${ink}"/></svg>`;
const badge =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="14 12 76 76">` +
  `${letter.replace(ink, "#ffffff")}</svg>`;

/** Se pinta a mucha resolución y se reduce, que da mejores bordes que pintarlo ya pequeño. */
const png = (svg, size) =>
  sharp(Buffer.from(svg), { density: 1200 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toBuffer();

/** Un `.ico` es una cabecera, una ficha de 16 bytes por imagen y los PNG detrás. */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, i) => {
    const entry = 6 + 16 * i;
    head.writeUInt8(size, entry);
    head.writeUInt8(size, entry + 1);
    head.writeUInt16LE(1, entry + 4);
    head.writeUInt16LE(32, entry + 6);
    head.writeUInt32LE(data.length, entry + 8);
    head.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map(({ data }) => data)]);
}

const files = {
  "public/brand/fillgood-logo.png": png(logo, 512),
  "public/icons/icon-192.png": png(logo, 192),
  "public/icons/icon-512.png": png(logo, 512),
  "public/icons/icon-maskable-192.png": png(fullBleed(0.82), 192),
  "public/icons/icon-maskable-512.png": png(fullBleed(0.82), 512),
  "public/icons/badge-96.png": png(badge, 96),
  "assets/alexa/skill-icon-108.png": png(fullBleed(0.82), 108),
  "assets/alexa/skill-icon-512.png": png(fullBleed(0.82), 512),
  "src/app/apple-icon.png": png(fullBleed(1), 180),
  "src/app/icon.png": png(small, 256),
  "src/app/favicon.ico": Promise.all(
    [16, 32, 48].map(async (size) => ({ size, data: await png(small, size) })),
  ).then(ico),
};

for (const [file, data] of Object.entries(files)) {
  writeFileSync(at(file), await data);
  console.log(file);
}
