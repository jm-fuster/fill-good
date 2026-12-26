import { useEffect, useEffectEvent } from "react";

/**
 * Lo que se pega en un campo de una línea, si trae varias. El navegador las junta con
 * espacios y ya no hay forma de saber dónde acababa cada una, así que hay que cogerlo
 * antes.
 *
 * Se mira en `beforeinput` y no en `paste`: el teclado de Android tiene su propio botón
 * de pegar, encima de las teclas, y mete el texto como si se hubiera escrito. Va con
 * `addEventListener` porque el `onBeforeInput` de React es otra cosa.
 *
 * @param onLines Recibe cómo quedaría el campo. Si devuelve `false`, se pega como
 *   siempre. También se llama con una sola línea que no quepa entera.
 */
export function usePastedLines(
  field: React.RefObject<HTMLInputElement | null>,
  onLines: (text: string) => boolean,
) {
  const receive = useEffectEvent((event: InputEvent) => {
    const { data } = event;
    const input = field.current;
    if (!input || !data || data.length < 2 || !event.cancelable) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const text = input.value.slice(0, start) + data + input.value.slice(end);
    // Copiar una línea suelta se trae a veces el salto del final: no son dos.
    const hasLines = /\S\s*[\r\n]\s*\S/.test(data);
    const fits = input.maxLength < 0 || text.length <= input.maxLength;
    if ((hasLines || !fits) && onLines(text)) event.preventDefault();
  });

  useEffect(() => {
    const input = field.current;
    const onBeforeInput = (event: InputEvent) => receive(event);
    input?.addEventListener("beforeinput", onBeforeInput);
    return () => input?.removeEventListener("beforeinput", onBeforeInput);
  }, [field]);
}
