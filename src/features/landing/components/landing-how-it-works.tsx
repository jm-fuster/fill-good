import { PageContainer } from "@/components/layout/page-container";
import { FillOnView } from "./fill-on-view";
import { SectionTitle } from "./section-title";
import { StandingIcon } from "./standing-icon";

// Cada paso llena un poco más el suyo.
const STEPS = [
  {
    icon: "ticket",
    level: 1 / 3,
    title: "Escanea el ticket",
    body: "Haz una foto al salir del súper. La IA la convierte en productos con sus precios.",
  },
  {
    icon: "nevera",
    level: 2 / 3,
    title: "Tu despensa al día con cada ticket",
    body: "El inventario refleja lo que hay en casa y avisa de lo que caduca.",
  },
  {
    icon: "carrito",
    level: 1,
    title: "Compra solo lo que falta",
    body: "La lista compartida te sugiere lo que se agota, sin duplicados.",
  },
];

/** Los tres pasos, de pie en la misma balda. En el móvil van uno debajo de otro. */
export function LandingHowItWorks() {
  return (
    <section className="w-full py-16 md:py-24">
      <PageContainer className="px-4 sm:px-6">
        <SectionTitle>
          Del ticket a la despensa, <br className="hidden md:inline" />
          en un minuto
        </SectionTitle>

        <FillOnView>
          <ol className="mt-10 grid gap-9 md:mt-14 md:grid-cols-3 md:gap-0">
            {STEPS.map(({ icon, level, title, body }) => (
              <li
                key={icon}
                className="flex items-start gap-5 md:flex-col md:items-stretch md:gap-6"
              >
                <div className="shrink-0 md:border-b-4 md:border-ink">
                  <StandingIcon
                    id={icon}
                    level={level}
                    size={176}
                    className="size-20 md:size-44"
                  />
                </div>
                <div className="min-w-0 md:pr-10">
                  <h3 className="font-heading text-xl leading-snug font-semibold text-balance">
                    {title}
                  </h3>
                  <p className="mt-1.5 text-pretty text-muted-foreground">{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </FillOnView>
      </PageContainer>
    </section>
  );
}
