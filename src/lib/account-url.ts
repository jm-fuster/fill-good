/**
 * Crear la cuenta o entrar, y acabar en `back`.
 *
 * Va en un `<a>` y no en un `<Link>`: el router recuerda 30 s lo que has visitado
 * (`staleTimes`), así que quien crea la cuenta deprisa volvería a la página de antes
 * de tenerla. La de una invitación, por ejemplo, le pediría crearla otra vez.
 */
export const accountUrl = (page: "/sign-in" | "/sign-up", back: string) =>
  `${page}?redirect_url=${encodeURIComponent(back)}`;
