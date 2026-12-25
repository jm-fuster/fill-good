/**
 * Dónde contesta la API de Clerk que usa su cliente en el navegador
 * (`https://clerk.tudominio.com`), o cadena vacía si no hay clave.
 *
 * Va DERIVADO de la clave pública, que lo lleva dentro en base64
 * (`pk_live_<base64("clerk.tudominio.com$")>`), y no escrito a mano. Lo estuvo, en la
 * CSP, y apuntaba al dominio de OTRO proyecto (clerk.pickpal.…): el día que la CSP
 * pasara a enforcing habría bloqueado todas las llamadas a Clerk, incluido el cierre
 * de sesión. Derivado, cada entorno sale con el suyo sin tocar nada.
 */
export function clerkApiOrigin(): string {
  const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
  const host = Buffer.from(key.replace(/^pk_(test|live)_/, ""), "base64")
    .toString("utf8")
    .replace(/\$$/, "");
  return /^[a-z0-9.-]+$/i.test(host) ? `https://${host}` : "";
}
