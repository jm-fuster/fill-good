import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Parkinsans } from "next/font/google";
import { SerwistProvider } from "@serwist/next/react";

import { clerkAppearance, clerkLocalization } from "@/components/clerk-config";
import { PageCacheOnVisit } from "@/components/page-cache-on-visit";
import { ThemeProvider } from "@/components/theme-provider";
import { SessionEndCleanup } from "@/features/account/components/session-end-cleanup";
import { INSTALL_CAPTURE_SCRIPT } from "@/features/push/install-capture";
import { Toaster } from "@/components/ui/sonner";

import { LEGAL_OWNER } from "./(legal)/legal-config";
import "./globals.css";

// La letra de Nivel, que es la de todas las páginas. La de reserva va en `nivel.css`,
// que Next no tiene las medidas de esta.
const parkinsans = Parkinsans({
  variable: "--font-parkinsans",
  subsets: ["latin"],
  adjustFontFallback: false,
});

// La del aspecto anterior (`lib/look.ts`). Sin precarga: casi nadie la usa, y
// entonces ni se descarga.
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  preload: false,
});

// Sin precarga: la monoespaciada solo sale en un puñado de sitios (código de
// invitación, tabla de precios de un producto, tooltip de las gráficas) y
// precargarla metía ~23 KB de fuente en la primera carga de TODAS las páginas,
// compitiendo con el CSS y el JS. Se descarga cuando algo la usa; el fallback
// con métricas ajustadas que genera next/font evita el salto de maquetación.
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

export const metadata: Metadata = {
  title: {
    default: "Fill Good — Compra lo justo, ahorra más",
    template: "%s · Fill Good",
  },
  description:
    "Controla tu despensa, compra solo lo que falta y ahorra: inventario, lista de la compra, escaneo de tickets, precios y menús semanales.",
  applicationName: "Fill Good",
  // La vista previa al compartir un enlace: el título y la descripción son los de
  // cada página, y la imagen, `opengraph-image.png`, la misma para todas. Esa
  // imagen necesita la dirección entera, y el dominio lo pone Vercel.
  metadataBase: new URL(
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "http://localhost:3000",
  ),
  openGraph: { siteName: "Fill Good", locale: "es_ES", type: "website" },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Fill Good",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f0fa" },
    { media: "(prefers-color-scheme: dark)", color: "#1a0b23" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      // La marca de Nivel (ver `LookProvider`).
      data-look="nivel"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${parkinsans.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: INSTALL_CAPTURE_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <ClerkProvider
          localization={clerkLocalization}
          appearance={clerkAppearance}
          waitlistUrl="/lista-de-espera"
          // A quién escribe su botón de ayuda. Sin esto, Clerk se inventa un
          // `support@` con el dominio de la app, que no tiene buzón.
          supportEmail={LEGAL_OWNER.email}
        >
          {/*
            Los dos valores por defecto de Serwist, apagados a propósito:
             - `reloadOnOnline` recargaba la página entera al volver la red, y
               con ella se iba lo que estuviera a medias —una revisión de ticket
               de treinta líneas, una receta sin guardar—. Justo lo que pasa en
               el garaje del súper o al saltar de wifi a 4G. `/offline` ya se
               recarga sola cuando vuelve la red (`offline-actions.tsx`).
             - `cacheOnNavigation` pedía un SSR completo de la página en cada
               `replaceState` del router; lo sustituye `PageCacheOnVisit`.
          */}
          <SerwistProvider
            swUrl="/sw.js"
            disable={process.env.NODE_ENV === "development"}
            reloadOnOnline={false}
            cacheOnNavigation={false}
          >
            <PageCacheOnVisit />
            <ThemeProvider
              attribute="class"
              defaultTheme="system"
              enableSystem
              disableTransitionOnChange
            >
              {children}
              <Toaster position="top-center" />
              {/* Purga el dispositivo al terminar la sesión por CUALQUIER vía
                  (también el menú de Clerk o una sesión revocada). */}
              <SessionEndCleanup />
            </ThemeProvider>
          </SerwistProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
