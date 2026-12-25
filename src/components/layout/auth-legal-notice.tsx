import Link from "next/link";

const LINK = "underline underline-offset-2 hover:text-foreground";

/**
 * Información en el momento del alta (art. 13 RGPD: informar al recoger los
 * datos). Va en /sign-up y TAMBIÉN en /sign-in: quien entra por primera vez con
 * Google desde el inicio de sesión crea la cuenta ahí, sin pasar por el alta. Y en
 * /lista-de-espera, que recoge el correo antes de que haya cuenta: ahí no se aceptan
 * términos porque todavía no hay nada que usar.
 *
 * 18 años y no los 14 de la LOPDGDD: los términos de la API de Gemini prohíben
 * usarla en servicios «likely to be accessed by individuals under the age of
 * 18». La política no se «acepta» —se informa—, por eso solo se aceptan los
 * términos.
 */
export function AuthLegalNotice({
  action,
}: {
  action: "entrar" | "crear" | "esperar";
}) {
  return (
    <p className="max-w-sm text-center text-xs text-pretty text-muted-foreground">
      {action === "esperar" ? (
        "Al dejar tu correo confirmas que tienes al menos 18 años. Solo lo usamos para avisarte."
      ) : (
        <>
          {action === "crear"
            ? "Al crear una cuenta"
            : "Si es la primera vez que entras, al crear tu cuenta"}{" "}
          confirmas que tienes al menos 18 años y aceptas los{" "}
          <Link href="/terminos" target="_blank" rel="noreferrer" className={LINK}>
            términos
          </Link>
          .
        </>
      )}{" "}
      Cómo tratamos tus datos, en la{" "}
      <Link href="/privacidad" target="_blank" rel="noreferrer" className={LINK}>
        política de privacidad
      </Link>
      .
    </p>
  );
}
