"use client";

import { useLook } from "@/components/look-provider";
import { NivelIcon, type LiquidTone } from "@/components/nivel-icon";
import {
  ClassicProductIcon,
  type ProductIconProps,
} from "@/components/product-icon-classic";
import { resolveNivelIcon } from "@/lib/product-icons/nivel/resolve";

/**
 * El icono de un producto o de una categoría, con los dibujos del aspecto elegido
 * (`lib/look.ts`).
 *
 * En celdas de producto: `<ProductIcon slug={productIcon} name={productName}
 * categoryIcon={categoryIcon} />`. En cabeceras de categoría basta `categoryIcon`.
 *
 * En Nivel no todo está dibujado: un producto sin dibujo sale en su envase, y un
 * icono suelto (los del selector), con el de siempre.
 */
export function ProductIcon({
  level,
  tone,
  ...props
}: ProductIconProps & {
  /** Cuánto queda, de 0 a 1. Solo se ve en Nivel, igual que `tone`. */
  level?: number;
  /** Si corre prisa. */
  tone?: LiquidTone;
}) {
  const drawing = useLook() === "nivel" ? resolveNivelIcon(props) : null;
  if (!drawing) return <ClassicProductIcon {...props} />;
  return (
    <NivelIcon
      {...drawing}
      level={level}
      tone={tone}
      size={props.size}
      className={props.className}
    />
  );
}
