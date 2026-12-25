import Link from "next/link";

/** La salida de quien no puede o no quiere crear la cuenta. */
export function AuthNoAccount() {
  return (
    <p className="max-w-sm text-center text-sm text-pretty text-muted-foreground">
      Para la lista de la compra no hace falta cuenta.{" "}
      <Link
        href="/lista-sin-cuenta"
        className="whitespace-nowrap underline underline-offset-2 hover:text-foreground"
      >
        Empezar sin ella
      </Link>
    </p>
  );
}
