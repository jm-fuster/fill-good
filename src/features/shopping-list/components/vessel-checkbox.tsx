import { Checkbox } from "radix-ui";

import { NivelProductIcon } from "@/components/nivel-icon";
import { cn } from "@/lib/utils";
import type { ListItem } from "../queries";

/**
 * La casilla de un artículo de la lista en Nivel: su dibujo, vacío mientras falta y
 * lleno al cogerlo.
 */
export function VesselCheckbox({
  item,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Checkbox.Root>, "checked"> & {
  item: Pick<ListItem, "name" | "productIcon" | "categoryIcon" | "isChecked">;
}) {
  return (
    <Checkbox.Root
      {...props}
      checked={item.isChecked}
      className={cn(
        "flex w-13 shrink-0 items-center self-stretch rounded-control -outline-offset-2 transition-transform active:scale-95",
        className,
      )}
    >
      <NivelProductIcon
        slug={item.productIcon}
        name={item.name}
        categoryIcon={item.categoryIcon}
        size={42}
        level={item.isChecked ? 1 : 0}
      />
    </Checkbox.Root>
  );
}
