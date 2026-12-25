import { cn } from "@/lib/utils";

/** Cada entrada de `nav-items.ts`: el trazo y, debajo, lo que se llena. */
const ICONS: Record<string, { lines: string; liquid?: string }> = {
  "/hoy": {
    lines:
      "M16.3 12a4.3 4.3 0 1 1-8.6 0a4.3 4.3 0 0 1 8.6 0M12 2.3V4.2M12 19.8V21.7M2.3 12H4.2M19.8 12H21.7M5.2 5.2L6.5 6.5M17.5 17.5L18.8 18.8M5.2 18.8L6.5 17.5M17.5 6.5L18.8 5.2",
    liquid: "M16.3 12a4.3 4.3 0 1 1-8.6 0a4.3 4.3 0 0 1 8.6 0",
  },
  "/lista": {
    lines:
      "M3 3.8H9.6V6.4A3.3 3.3 0 0 1 3 6.4ZM3 13.8H9.6V16.4A3.3 3.3 0 0 1 3 16.4ZM14 6.2H21.2M14 16.2H21.2",
    liquid:
      "M3 3.8H9.6V6.4A3.3 3.3 0 0 1 3 6.4ZM3 13.8H9.6V16.4A3.3 3.3 0 0 1 3 16.4Z",
  },
  "/escanear": {
    lines:
      "M5.5 21V3.5H18.5V21L16.3 19.3L14.2 21L12 19.3L9.8 21L7.7 19.3ZM9 8H15M9 12H15",
  },
  "/menus": {
    lines:
      "M3 11.5H21C21 16.7 17 20.7 12 20.7S3 16.7 3 11.5ZM9 8.3C8.3 7 9.7 6.3 9 4.5M14 8.3C13.3 7 14.7 6.3 14 4.5",
    liquid: "M3 11.5H21C21 16.7 17 20.7 12 20.7S3 16.7 3 11.5Z",
  },
  "/inventario": {
    lines:
      "M7.5 3.2H16.5V7H7.5ZM7.5 7C5.5 8.2 4.7 9.5 4.7 11.5V18.5C4.7 20 5.7 21 7.2 21H16.8C18.3 21 19.3 20 19.3 18.5V11.5C19.3 9.5 18.5 8.2 16.5 7M4.7 13H19.3",
    liquid:
      "M4.7 13H19.3V18.5C19.3 20 18.3 21 16.8 21H7.2C5.7 21 4.7 20 4.7 18.5Z",
  },
  "/perfil": {
    lines:
      "M16 8a4 4 0 1 1-8 0a4 4 0 0 1 8 0M4.5 20.5C4.5 17 7.5 15 12 15S19.5 17 19.5 20.5Z",
    liquid:
      "M16 8a4 4 0 1 1-8 0a4 4 0 0 1 8 0M4.5 20.5C4.5 17 7.5 15 12 15S19.5 17 19.5 20.5Z",
  },
};

/** El icono de una entrada de la navegación en Nivel. Estás donde hay líquido. */
export function NivelNavIcon({
  href,
  active,
  className,
  ...svg
}: { href: string; active: boolean } & React.ComponentProps<"svg">) {
  const { lines, liquid } = ICONS[href];
  return (
    <svg
      viewBox="0 0 24 24"
      width={24}
      height={24}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={cn("shrink-0", className)}
      {...svg}
    >
      {active && liquid ? (
        <path d={liquid} className="fill-liquid stroke-none" />
      ) : null}
      <path d={lines} />
    </svg>
  );
}
