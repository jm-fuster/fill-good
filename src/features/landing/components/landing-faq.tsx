import { ChevronDown } from "lucide-react";

import { PageContainer } from "@/components/layout/page-container";
import { isSignUpOpen } from "@/lib/sign-up";
import { SectionTitle } from "./section-title";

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
    <section className="w-full py-16 md:py-24">
      <PageContainer className="grid gap-8 px-4 sm:px-6 lg:grid-cols-[5fr_7fr] lg:gap-14">
        <SectionTitle>Preguntas frecuentes</SectionTitle>

        <div className="divide-y divide-border border-y border-border">
          {faqs(signUpOpen).map((faq) => (
            <details key={faq.q} className="group">
              <summary className="flex min-h-15 cursor-pointer list-none items-center justify-between gap-3 rounded-lg py-3 text-lg font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                <span>{faq.q}</span>
                <ChevronDown
                  aria-hidden
                  className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                />
              </summary>
              <p className="max-w-[62ch] pb-5 text-pretty text-muted-foreground">
                {faq.a}
              </p>
            </details>
          ))}
        </div>
      </PageContainer>
    </section>
  );
}
