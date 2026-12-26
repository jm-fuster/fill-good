/**
 * Leer y guardar en `localStorage` sin que falle nunca.
 *
 * Con las cookies bloqueadas falla hasta nombrarlo, y sin sitio en el móvil, guardar. Lo que
 * el navegador no ha dejado guardar vale mientras la página siga abierta: ni una preferencia
 * ni un formulario a medias pueden tirar la pantalla que los lee.
 */
const notSaved = new Map<string, string | null>();

export function readStored(key: string): string | null {
  const value = notSaved.get(key);
  if (value !== undefined) return value;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    notSaved.delete(key);
  } catch {
    notSaved.set(key, value);
  }
}
