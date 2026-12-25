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
  if (useLook() !== "nivel") return <ClassicProductIcon {...props} />;
  return (
    <NivelIcon
      {...resolveNivelIcon(props)}
      level={level}
      tone={tone}
      size={props.size}
      className={props.className}
    />
  );
}
