/** Las pantallas a las que se puede volver desde una que tiene varias puertas. */
const PLACES = {
  hoy: { href: "/hoy", label: "Hoy" },
  lista: { href: "/lista", label: "Lista" },
  menus: { href: "/menus", label: "Menús" },
  inventario: { href: "/inventario", label: "Inventario" },
  platos: { href: "/inventario/platos", label: "Qué puedes cocinar" },
};

/** De dónde se ha venido, según el `?desde=` de la dirección. */
export function backTo(desde: string | undefined): {
  href: string;
  label: string;
} {
  return desde !== undefined && Object.hasOwn(PLACES, desde)
    ? PLACES[desde as keyof typeof PLACES]
    : PLACES.inventario;
}
