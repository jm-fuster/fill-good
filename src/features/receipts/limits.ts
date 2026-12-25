/**
 * Lo que puede ocupar un ticket, foto o PDF. Vercel corta las peticiones de más de
 * 4,5 MB antes de que lleguen a la app, así que se mira en el navegador, que es donde
 * aún se puede decir. A las fotos no les afecta: se comprimen a menos de un mega.
 *
 * En un módulo sin zod porque llega al navegador, como `recipes/limits.ts`.
 */
export const MAX_TICKET_BYTES = 4 * 1024 * 1024;

export const TICKET_TOO_BIG =
  "El archivo ocupa demasiado (máx. 4 MB). Prueba con una foto del ticket.";
