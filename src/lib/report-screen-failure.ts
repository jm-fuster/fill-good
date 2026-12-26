/**
 * Avisa de una pantalla que se ha roto en el navegador.
 *
 * Es el fallo que no se veía desde ningún sitio: pasa en el móvil de alguien, el
 * servidor no se entera, y quien lo sufre reintenta y se calla. Va con
 * `sendBeacon`, que sale aunque la persona cierre la app en ese momento, y no se
 * espera respuesta. Los que traen `digest` vienen del servidor, que ya los apuntó.
 *
 * Qué se guarda y qué no lo decide el servidor (`failure-shape.ts`): el tipo, la
 * frase del error sin valores y la pantalla sin sus ids.
 */
export function reportScreenFailure(error: Error & { digest?: string }): void {
  if (error.digest) return;
  try {
    navigator.sendBeacon(
      "/api/fallos",
      JSON.stringify({
        name: String(error.name).slice(0, 60),
        message: String(error.message).slice(0, 500),
        path: window.location.pathname.slice(0, 200),
      }),
    );
  } catch {
    // Un navegador que no lo deja enviar: la pantalla rota ya es bastante.
  }
}
