/**
 * La dirección de una invitación: `/unirse/CÓDIGO?de=SEÑAS`.
 *
 * El código es del HOGAR, así que quién invita va aparte, en `de`: ocho letras y
 * cifras que solo sirven para reconocer a uno de sus miembros
 * (`invite-preview.ts`). Sin nada de servidor, porque también mira esto el
 * service worker.
 */

/** ¿Es la página de una invitación? */
export const isInvitePage = (pathname: string): boolean =>
  pathname.startsWith("/unirse/");

/** La dirección, sin el dominio. */
export const invitePath = (code: string, ref: string | null): string =>
  `/unirse/${code}${ref ? `?de=${ref}` : ""}`;

/**
 * El código que trae la dirección, o null si ahí no puede haber uno. Se corta en
 * lo primero que no sea letra o cifra: al pegar el enlace en un mensaje es fácil
 * que se le quede pegado un punto o un paréntesis.
 */
export function readInviteCode(segment: string): string | null {
  const code = /^[a-z0-9]{6,12}(?![a-z0-9])/i.exec(segment)?.[0];
  return code?.toUpperCase() ?? null;
}

/** Las señas de quien invita, o null si no vienen o no tienen esa forma. */
export function readInviteRef(value: unknown): string | null {
  return typeof value === "string" && /^[0-9a-f]{8}$/.test(value) ? value : null;
}
