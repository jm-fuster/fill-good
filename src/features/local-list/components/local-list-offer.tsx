"use client";

import { useMemo } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { CatalogProduct } from "@/features/shopping-list/queries";
import type { AddInput } from "@/features/shopping-list/quick-add";
import { nameList } from "@/lib/name-list";
import { asAdditions } from "../handover";
import { localRows } from "../storage";
import { useLocalRows } from "../use-local-rows";

/**
 * En la lista de un hogar, lo que se apuntó en este móvil sin haber entrado.
 *
 * Se pregunta en vez de juntarlo sin más: esta lista la ven otras personas, y lo de
 * aquí puede ser de hace semanas. Solo pasa sin preguntar a un hogar recién creado
 * (`MoveLocalList`), donde no hay nadie más ni nada apuntado.
 */
export function LocalListOffer({
  catalog,
  onAdd,
  onAnswered,
}: {
  catalog: CatalogProduct[];
  onAdd: (inputs: AddInput[], onUndo: () => void) => void;
  /** La tarjeta se va: toca llevar el foco a otro sitio. */
  onAnswered: () => void;
}) {
  const rows = useLocalRows();
  const additions = useMemo(
    () => asAdditions(rows ?? [], catalog),
    [rows, catalog],
  );
  const count = additions.length;
  if (rows === null || count === 0) return null;

  const saved = rows;
  const bringBack = () => localRows.write(saved);

  function answer() {
    localRows.write([]);
    onAnswered();
  }

  function discard() {
    answer();
    toast("Lista borrada de este dispositivo", {
      duration: 5000,
      action: { label: "Deshacer", onClick: bringBack },
    });
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-dashed p-3 print:hidden">
      <div>
        <h2 className="text-sm font-medium">
          {count === 1
            ? "Tienes 1 producto apuntado sin cuenta"
            : `Tienes ${count} productos apuntados sin cuenta`}
        </h2>
        <p className="mt-1 text-sm break-words text-muted-foreground">
          {nameList(additions.map((item) => item.name))}. ¿
          {count === 1 ? "Lo" : "Los"} pasas a esta lista?
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => {
            onAdd(additions, bringBack);
            answer();
          }}
        >
          Pasar a esta lista
        </Button>
        <Button variant="ghost" onClick={discard}>
          {count === 1 ? "Borrarlo" : "Borrarlos"}
        </Button>
      </div>
    </section>
  );
}
