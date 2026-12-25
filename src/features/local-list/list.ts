import type { EditableList } from "@/features/shopping-list/list-store";
import {
  sortSyncedItems,
  type SyncedItem,
} from "@/features/shopping-list/list-sync";
import { withPending } from "@/features/shopping-list/outbox";
import { newRowId } from "@/features/shopping-list/row-id";
import { localRows, type RowStorage } from "./storage";

/** Lo que se cambia de una línea desde su editor. */
export type LineEdit = Pick<
  SyncedItem,
  "name" | "productId" | "quantity" | "unit"
>;

/**
 * La lista de quien no tiene cuenta: se le hace lo mismo que a la de un hogar
 * (`list-store.ts`), pero no hay a quién enviárselo.
 */
export type LocalList = EditableList & {
  /** `false` si la línea ya no está: la ha quitado otra pestaña. */
  edit: (id: string, line: LineEdit) => boolean;
  /** Quita lo que está en el carro y lo devuelve, para poder deshacerlo. */
  finish: () => SyncedItem[];
};

export function createLocalList({ read, write }: RowStorage): LocalList {
  const save = (rows: SyncedItem[]) => write(sortSyncedItems(rows));

  /** Cambia una línea, si sigue estando. */
  function update(id: string, next: (row: SyncedItem) => SyncedItem): boolean {
    const rows = read();
    if (!rows.some((row) => row.id === id)) return false;
    save(rows.map((row) => (row.id === id ? next(row) : row)));
    return true;
  }

  return {
    items: read,
    change: (id, fields) => {
      update(id, (row) => withPending(row, fields));
    },
    step: (id, next) => {
      update(id, (row) => ({ ...row, quantity: next(row) }));
    },
    edit: (id, line) => update(id, (row) => ({ ...row, ...line })),
    create: (line) => {
      const rows = read();
      save([
        ...rows,
        {
          ...line,
          id: newRowId(),
          isChecked: false,
          position: rows.reduce((max, row) => Math.max(max, row.position), 0) + 1,
          createdAt: new Date().toISOString(),
        },
      ]);
    },
    remove: (id) => {
      const rows = read();
      const removed = rows.find((row) => row.id === id);
      if (removed) save(rows.filter((row) => row !== removed));
      return removed;
    },
    restore: (row) => save([...read().filter(({ id }) => id !== row.id), row]),
    finish: () => {
      const rows = read();
      const bought = rows.filter((row) => row.isChecked);
      if (bought.length > 0) save(rows.filter((row) => !row.isChecked));
      return bought;
    },
  };
}

export const localList = createLocalList(localRows);
