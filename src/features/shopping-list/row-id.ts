/**
 * El id de una fila nueva lo pone el móvil y es ya el definitivo: por eso repetir
 * un envío no la duplica. `randomUUID` solo existe con https, y la app también se
 * prueba desde el móvil contra el ordenador, por http.
 */
export function newRowId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
  return [[0, 4], [4, 6], [6, 8], [8, 10], [10, 16]]
    .map(([from, to]) => hex.slice(from, to).join(""))
    .join("-");
}
