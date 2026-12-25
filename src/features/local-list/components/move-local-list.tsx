"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";

import { GROUPED_KEY } from "@/features/shopping-list/storage-keys";
import { listSync } from "@/features/shopping-list/sync-client";
import { usePersistedChoice } from "@/hooks/use-persisted-flag";
import { moveTo } from "../handover";
import { localRows } from "../storage";
import { useLocalRows } from "../use-local-rows";

/**
 * Pasa a un hogar recién creado lo que se apuntó sin cuenta. No pregunta: es lo que
 * se prometió al ofrecer la cuenta (`AccountOffer`), y la lista de ese hogar está
 * vacía y no la ve nadie más.
 */
export function MoveLocalList({ listId }: { listId: string }) {
  const rows = useLocalRows();
  const [grouped, setGrouped] = usePersistedChoice(GROUPED_KEY);
  const [count, setCount] = useState(0);
  // Cuántos eran, para decirlo: en cuanto se pasan, aquí ya no queda ninguno.
  if (rows && rows.length > count) setCount(rows.length);

  useEffect(() => {
    if (!rows || rows.length === 0) return;
    // Primero se apuntan como pendientes de enviar, que también se guarda en el
    // móvil: si se cierra la app aquí en medio, no se pierde nada.
    listSync.update(listId, (box, now) => moveTo(box, rows, now));
    localRows.write([]);
    // Estaba por pasillos. La de un hogar empieza sin agrupar, y encontrársela
    // colocada de otra manera se lee como que es otra.
    if (grouped === null) setGrouped("1");
  }, [rows, listId, grouped, setGrouped]);

  if (count === 0) return null;
  return (
    <p
      role="status"
      className="mb-6 flex items-center justify-center gap-1.5 text-sm text-pretty"
    >
      <Check className="size-4 shrink-0 text-success" aria-hidden />
      {count === 1
        ? "El producto que tenías apuntado ya está en tu lista."
        : `Los ${count} productos que tenías apuntados ya están en tu lista.`}
    </p>
  );
}
