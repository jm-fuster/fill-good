import type { ProductIconProps } from "@/components/product-icon-classic";
import {
  resolveNivelIcon,
  type NivelDrawing,
} from "@/lib/product-icons/nivel/resolve";
import { NIVEL_LABELS } from "@/lib/product-icons/nivel/slugs";
import { NIVEL_SPRITE_URL } from "@/lib/product-icons/nivel/sprite-url";
import { cn } from "@/lib/utils";

/** Los dibujos, solo fuera del navegador (el porqué, en `product-icon-classic.tsx`). */
const SERVER_BODIES: Record<string, string> | null = process.browser
  ? null
  : // eslint-disable-next-line @typescript-eslint/no-require-imports -- un `import` estático metería los dibujos en el JS del navegador; Next elimina esta rama al compilar para él.
    require("@/lib/product-icons/nivel/bodies").NIVEL_BODIES;

/** De qué es el líquido: lo normal es amarillo, y el color solo avisa de la prisa. */
export type LiquidTone = "soon" | "expired";

export const LIQUID_TONE: Record<LiquidTone, string> = {
  soon: "[--n-liquid:var(--n-liquid-soon)]",
  expired: "[--n-liquid:var(--n-liquid-expired)]",
};

/** Por debajo no se leen dos letras, y por debajo del segundo no cabe ni su hueco. */
const MIN_LETTERS_PX = 40;
const MIN_LABEL_PX = 28;

/** Lo que ocupa una letra de Parkinsans en negrita, en em. */
const widthOf = (letter: string) =>
  /[MWmw]/.test(letter) ? 1 : /[ILfijlrtí]/.test(letter) ? 0.44 : 0.74;

/** La etiqueta de un envase con sus dos letras, que solo pueden ser letras. */
function labelOf({ id, letters }: NivelDrawing, size: number) {
  const box = NIVEL_LABELS[id as keyof typeof NIVEL_LABELS];
  if (!box || !letters || size < MIN_LABEL_PX) return "";
  const { x, y, w, h, rx } = box;
  const rect =
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="var(--n-glass)"` +
    ` stroke="var(--n-ink)" stroke-width="var(--n-thin)"/>`;
  if (size < MIN_LETTERS_PX) return rect;
  // Más pequeña si las dos letras son de las anchas («Ma»), que se salían.
  const fits = (w - 4) / (widthOf(letters[0]) + widthOf(letters[1]));
  return (
    rect +
    `<text x="${x + w / 2}" y="${y + h / 2}" text-anchor="middle" dominant-baseline="central"` +
    ` font-size="${Math.min(h * 0.86, fits).toFixed(1)}" font-weight="700" fill="var(--n-ink)">${letters}</text>`
  );
}

/**
 * Un dibujo de Nivel: un recipiente lleno hasta `level`. Los originales son los SVG
 * de `assets/nivel`, y qué dibujo le toca a cada producto lo dice `resolveNivelIcon`.
 *
 * El trazo engorda en los tamaños pequeños para que se vea igual de firme. Al
 * cambiar de nivel el líquido sube o baja, y se pasa un poco antes de quedarse
 * quieto; con `prefers-reduced-motion` aparece ya en su sitio.
 */
export function NivelIcon({
  id,
  letters,
  level = 1,
  tone,
  size = 24,
  className,
}: NivelDrawing & {
  /** Cuánto queda, de 0 a 1. */
  level?: number;
  tone?: LiquidTone;
  size?: number;
  className?: string;
}) {
  const label = labelOf({ id, letters }, size);
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
      className={cn(
        "shrink-0 transition-[--n-level] duration-450 ease-[cubic-bezier(0.3,1.25,0.5,1)]",
        size > 28
          ? "[--n-line:3.3] [--n-thin:2.7]"
          : "[--n-line:3.8] [--n-thin:3.1]",
        tone && LIQUID_TONE[tone],
        className,
      )}
      style={{ "--n-level": level } as React.CSSProperties}
      dangerouslySetInnerHTML={{
        __html:
          (SERVER_BODIES
            ? SERVER_BODIES[id]
            : `<use href="${NIVEL_SPRITE_URL}#${id}"/>`) + label,
      }}
      suppressHydrationWarning
    />
  );
}

/** El de un producto. Si no está dibujado sale su envase con dos letras. */
export function NivelProductIcon({
  slug,
  name,
  categoryIcon,
  ...icon
}: Omit<React.ComponentProps<typeof NivelIcon>, "id" | "letters"> &
  Pick<ProductIconProps, "slug" | "categoryIcon"> & { name: string }) {
  const drawing = resolveNivelIcon({ slug, name, categoryIcon });
  return drawing ? <NivelIcon {...drawing} {...icon} /> : null;
}
