import { LandingNav } from "./landing-nav";
import { LandingHero } from "./landing-hero";
import { LandingHowItWorks } from "./landing-how-it-works";
import { LandingFeatures } from "./landing-features";
import { PriceSpotlight } from "./price-spotlight";
import { LandingFaq } from "./landing-faq";
import { LandingCta } from "./landing-cta";
import { LandingFooter } from "./landing-footer";

/**
 * Landing pública de Fill Good (`/` sin sesión). Composición de secciones; toda
 * presentación (Server Components), sin queries ni actions: lo único que preguntan
 * algunas es si se puede crear una cuenta (`isSignUpOpen`). De cliente solo son la
 * jarra (`hero-jar.tsx`), los dibujos que se llenan al llegar a ellos
 * (`fill-on-view.tsx`) y el rótulo del botón de la lista, que cambia si ya hay una
 * empezada.
 * Landmarks: header (nav) + main + footer.
 */
export function LandingPage() {
  return (
    <>
      <LandingNav />
      <main className="flex-1">
        <LandingHero />
        <LandingHowItWorks />
        <LandingFeatures />
        <PriceSpotlight />
        <LandingFaq />
        <LandingCta />
      </main>
      <LandingFooter />
    </>
  );
}
