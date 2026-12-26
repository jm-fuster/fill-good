import { useEffect, useEffectEvent } from "react";

/** Dónde se ha pegado y qué había. */
export type Paste = {
  field: HTMLInputElement | HTMLTextAreaElement;
  /** Lo que queda escrito en el campo, sin lo seleccionado. */
  rest: string;
  /** Lo pegado, sin lo que ya había. */
  data: string;
};

/**
 * Lo que se pega en un campo, si trae varias líneas. En los de una el navegador las junta
 * con espacios y ya no hay forma de saber dónde acababa cada una, así que hay que cogerlo
 * antes.
 *
 * Se mira en `beforeinput` y no en `paste`: el teclado de Android tiene su propio botón
 * de pegar, encima de las teclas, y mete el texto como si se hubiera escrito. Va con
 * `addEventListener` porque el `onBeforeInput` de React es otra cosa.
 *
 * @param scope El campo, o un formulario para enterarse de los de todos sus campos.
 * @param onLines Recibe cómo quedaría el campo. Si devuelve `false`, se pega como
 *   siempre. También se llama con una sola línea que no quepa entera.
 * @param options.oneLine Que avise también al pegar una línea que sí cabe.
 */
export function usePastedLines(
  scope: React.RefObject<HTMLElement | null>,
  onLines: (text: string, paste: Paste) => boolean,
  { oneLine = false }: { oneLine?: boolean } = {},
) {
  const receive = useEffectEvent((event: InputEvent) => {
    const field = event.target;
    const isField =
      field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement;
    const data = event.data ?? event.dataTransfer?.getData("text/plain");
    if (!isField || !data || data.length < 2 || !event.cancelable) return;
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? start;
    const before = field.value.slice(0, start);
    const after = field.value.slice(end);
    const text = before + data + after;
    // Copiar una línea suelta se trae a veces el salto del final: no son dos.
    const hasLines = /\S\s*[\r\n]\s*\S/.test(data);
    const fits = field.maxLength < 0 || text.length <= field.maxLength;
    // Del botón de pegar de Android no se sabe que lo es, pero un enlace nadie lo escribe
    // de una vez.
    const isPasted =
      event.inputType === "insertFromPaste" ||
      (event.inputType !== "insertCompositionText" && /https?:\/\/\S/i.test(data));
    const counts = hasLines || !fits || (oneLine && isPasted);
    if (counts && onLines(text, { field, rest: before + after, data })) {
      event.preventDefault();
    }
  });

  useEffect(() => {
    const element = scope.current;
    const onBeforeInput = (event: InputEvent) => receive(event);
    element?.addEventListener("beforeinput", onBeforeInput);
    return () => element?.removeEventListener("beforeinput", onBeforeInput);
  }, [scope]);
}
