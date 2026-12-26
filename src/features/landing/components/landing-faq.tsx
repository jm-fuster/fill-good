import { ChevronDown } from "lucide-react";

import { PageContainer } from "@/components/layout/page-container";
import { isSignUpOpen } from "@/lib/sign-up";
import { Reveal } from "./reveal";

const faqs = (signUpOpen: boolean) => [
  {
    q: "¿Cuánto cuesta?",
    a: "Nada. Fill Good es gratis.",
  },
  {
    q: "¿Necesito una cuenta?",
    a: `Para la lista de la compra, no: puedes empezar ya, se guarda en tu dispositivo y la mandas por WhatsApp a quien vaya al súper. Para compartirla con tu casa y que la veáis todos a la vez, llevar el inventario, leer tickets o planificar menús, sí, y ${
      signUpOpen
        ? "lo que tengas apuntado se pasa a tu hogar"
        : "por ahora no se pueden crear cuentas nuevas"
    }.`,
  },
  {
    q: "¿Funciona con mi supermercado?",
    a: "Sí. La IA lee el ticket (foto o PDF) de cualquier súper; no depende de integraciones.",
  },
  {
    q: "¿Tengo que instalar algo?",
    a: "No. Funciona en el navegador y, si quieres, la instalas como app en tu móvil.",
  },
  {
    q: "¿Quién ve mis datos?",
    a: "Los miembros de tu hogar, a quienes invitas con un código. Para leer los tickets, crear los menús y escribir recetas procesamos esos datos con la IA de Google (Gemini), solo si nos das permiso; lo explicamos en la política de privacidad.",
  },
  {
    q: "¿Cuántas personas pueden usarla?",
    a: "Toda la casa: misma despensa, misma lista y mismos precios para todos los miembros.",
  },
];

export async function LandingFaq() {
  const signUpOpen = await isSignUpOpen();
  return (
    <section className="w-full border-t border-border py-16 md:py-24">
      <PageContainer variant="narrow" className="px-4 sm:px-6">
        <Reveal>
          <h2 className="font-heading text-3xl font-semibold tracking-tight md:text-4xl">
            Preguntas frecuentes
          </h2>
        </Reveal>

        <Reveal delayMs={80}>
          <div className="mt-8 space-y-3">
            {faqs(signUpOpen).map((faq) => (
              <details
                key={faq.q}
                className="group rounded-lg border border-border bg-card"
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-medium [&::-webkit-details-marker]:hidden">
                  <span>{faq.q}</span>
                  <ChevronDown
                    aria-hidden
                    className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                  />
                </summary>
                <p className="px-4 pb-4 text-pretty text-muted-foreground">
                  {faq.a}
                </p>
              </details>
            ))}
          </div>
        </Reveal>
      </PageContainer>
    </section>
  );
}
