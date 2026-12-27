/**
 * Poner al día una despensa parada: cuándo se ofrece, qué sale sin marcar, qué se
 * escribe de cada fila y qué se recuerda de lo marcado. Lo ejecuta
 * `npm run check:repaso`; que la acción lo cumpla, `check:guardas`
 * (`catch-up-actions.check.ts`).
 *
 * Casi todo aquí falla callando. Si se ofrece de más, a una casa que usa la app se le
 * pide repasar cien cosas; si se ofrece de menos, la parada sigue recibiendo ocho
 * preguntas a la semana e ideas con comida de hace meses, que es lo que había. Y una
 * fila que alguien acaba de comprar no puede volver a cero porque otra persona abrió
 * la pantalla diez minutos antes.
 *
 * Van también las dos reglas que cuentan con el tiempo que lleva algo sin tocarse:
 * cuándo deja de contar para los platos y la lista (`unseenFor`) y cuándo, al comprar
 * más, lo de antes se da por gastado (`usedUpBy`). Si la primera se pasa de prudente, la
 * app cocina con tomates de hace un mes; si se queda corta, esconde los de ayer.
 *
 * Y lo marcado en el selector del primer día, que se guarda igual (`isFirstDay`): sin
 * eso, añadir a mano lo que no está en él hacía desaparecer el selector con todo lo demás.
 */
import {
  pantryStaleness,
  planCatchUp,
  probablyGone,
  unseenFor,
  usedUpBy,
} from "@/features/inventory/catch-up";
import {
  isFirstDay,
  isMarked,
  readMarks,
  writeMarks,
} from "@/features/inventory/catch-up-draft";
import type { LocationType } from "@/lib/supabase/types";

type Check = (nombre: string, condicion: boolean, extra?: unknown) => void;

const AHORA = Date.parse("2026-12-25T10:00:00.000Z");
const hace = (dias: number) => new Date(AHORA - dias * 86_400_000).toISOString();

/** Filas con existencias, sin tocar desde hace esos días. */
const filas = (cuantas: number, dias: number, location: LocationType = "pantry") =>
  Array.from({ length: cuantas }, () => ({ location, reviewedAt: null as string | null, updatedAt: hace(dias) }));
const parada = (...grupos: ReturnType<typeof filas>[]) => pantryStaleness(grupos.flat(), AHORA);

let contador = 0;
const fila = (
  name: string,
  dias: number,
  over: { location?: LocationType; quantity?: number; reviewedAt?: string; expiryDate?: string } = {},
) => ({
  id: `i${(contador += 1)}`,
  name,
  location: "fridge" as LocationType,
  quantity: 1,
  expiryDate: null as string | null,
  reviewedAt: null as string | null,
  updatedAt: hace(dias),
  ...over,
});

export function checkCatchUp(check: Check): void {
  console.log("\nCuándo una despensa está parada");
  {
    const r = parada(filas(38, 140, "fridge"), filas(5, 140, "freezer"), filas(38, 155));
    check("cuatro meses y medio sin tocar nada: se ofrece, con lo que lleva la que menos", r?.count === 81 && r.since === "4 meses", r);
  }
  check(
    "en una casa que usa la app, la sal y el laurel no cuentan: hacen falta dos tercios",
    parada(filas(39, 90), filas(21, 5, "fridge")) === null && parada(filas(40, 90), filas(20, 5, "fridge"))?.count === 40,
    [parada(filas(39, 90), filas(21, 5, "fridge")), parada(filas(40, 90), filas(20, 5, "fridge"))],
  );
  check("volver con un ticket no la pone al día: lo demás sigue igual de viejo", parada(filas(80, 140), filas(25, 0, "fridge"))?.count === 80);
  check("dos cosas no son una despensa parada, y ninguna tampoco", parada(filas(2, 140)) === null && parada(filas(3, 140))?.count === 3 && parada() === null);
  check(
    "en la nevera se duda antes y en el congelador después",
    parada(filas(5, 20, "fridge")) !== null && parada(filas(5, 20)) === null && parada(filas(5, 45, "freezer")) === null && parada(filas(5, 45)) !== null,
  );
  check(
    "lo que se dijo que quedaba la semana pasada es de fiar",
    parada(filas(5, 140).map((f) => ({ ...f, reviewedAt: hace(7) }))) === null,
  );
  {
    const dice = (dias: number, sitio?: LocationType) => parada(filas(3, dias, sitio))?.since;
    const r = [dice(20, "fridge"), dice(29.9, "fridge"), dice(30), dice(59), dice(61), dice(364), dice(800)];
    check("cuánto hace, a la baja: va detrás de «más de»", r.join() === "2 semanas,4 semanas,un mes,un mes,2 meses,un año,un año", r);
  }

  console.log("\nLo que ya no puede seguir en casa sale sin marcar");
  const ido = (...args: Parameters<typeof fila>) => probablyGone(fila(...args), AHORA);
  check("la lechuga, pasado el doble de lo que aguanta", !ido("Lechuga iceberg", 13) && ido("Lechuga iceberg", 15));
  check("y el pan de molde, aunque esté en la despensa", !ido("Pan de molde", 19, { location: "pantry" }) && ido("Pan de molde", 21, { location: "pantry" }));
  check("en el congelador sigue todo", !ido("Pechuga de pollo", 300, { location: "freezer" }) && ido("Pechuga de pollo", 300));
  check("de la nevera, lo que no se sabe cuánto aguanta: dos meses", !ido("Queso semicurado García Baquero", 59) && ido("Queso semicurado García Baquero", 61));
  check("y de la despensa no: el arroz de hace un año puede ser el mismo", !ido("Arroz redondo", 400, { location: "pantry" }) && !ido("Champú", 400, { location: "other" }));
  check("lo que alguien ha visto hace poco sigue ahí", !ido("Lechuga iceberg", 140, { reviewedAt: hace(2) }));
  check(
    "con la fecha del envase por delante no se duda; pasada, sí",
    !ido("Lechuga iceberg", 140, { expiryDate: "2026-12-25" }) && ido("Lechuga iceberg", 140, { expiryDate: "2026-12-24" }),
  );
  {
    const lleva = (...args: Parameters<typeof fila>) => unseenFor(fila(...args), AHORA);
    const r = [
      lleva("Pechuga de pollo", 3),
      lleva("Pechuga de pollo", 5.5),
      lleva("Pechuga de pollo", 9),
      lleva("Lechuga iceberg", 15),
      lleva("Lechuga iceberg", 70),
      lleva("Lechuga iceberg", 70, { quantity: 0 }),
    ];
    check("y se dice cuánto lleva; de lo que está a cero, nada", r.join() === ",5 días,una semana,2 semanas,2 meses,", r);
  }

  console.log("\nAl comprar más, lo de antes ya se ha gastado");
  {
    /** Comprado el día de Navidad, con lo de antes visto hace `dias`. */
    const gastado = (name: string, dias: number, over?: Parameters<typeof fila>[2], compra = "2026-12-25") =>
      usedUpBy(fila(name, dias, over), compra);
    check("pasado lo que suele aguantar, sin esperar al doble", !gastado("Pechuga de pollo", 1) && gastado("Pechuga de pollo", 2) && !gastado("Lechuga iceberg", 6) && gastado("Lechuga iceberg", 7));
    // Las 22:30 del 23 en Londres son las 23:30 en España, y las 23:30 son ya el 24.
    const visto = (reviewedAt: string) => gastado("Pechuga de pollo", 40, { reviewedAt });
    check("en días de calendario español, no en horas", visto("2026-12-23T22:30:00.000Z") && !visto("2026-12-23T23:30:00.000Z"));
    check("en el congelador, nunca", !gastado("Pechuga de pollo", 300, { location: "freezer" }));
    check("con la fecha del envase por delante tampoco", !gastado("Pechuga de pollo", 5, { expiryDate: "2026-12-25" }) && gastado("Pechuga de pollo", 5, { expiryDate: "2026-12-24" }));
    check("de la nevera, lo que no se sabe cuánto aguanta: dos meses", !gastado("Queso semicurado", 60) && gastado("Queso semicurado", 61));
    check("y el arroz se suma siempre: no se estropea", !gastado("Arroz redondo", 400, { location: "pantry" }));
    check("un ticket de antes no da por gastado lo que se vio después", !gastado("Pechuga de pollo", 2, {}, "2026-12-20"));
  }

  console.log("\nQué se escribe de cada fila");
  {
    /** Lo que le toca a una fila según lo que se conteste, y si ha cambiado entretanto. */
    const toca = (f: ReturnType<typeof fila>, here: boolean, seen = f.updatedAt) => {
      const plan = planCatchUp([f], [{ id: f.id, updatedAt: seen, here }], AHORA);
      return Object.entries(plan).filter(([, l]) => l.length > 0).map(([k]) => k).join() || "nada";
    };
    const arroz = fila("Arroz redondo", 140, { location: "pantry" });
    const lechuga = fila("Lechuga iceberg", 140);
    const huevos = fila("Huevos", 140, { quantity: 0 });
    check("sin marcar y con existencias: se acabó", toca(arroz, false) === "gone" && toca(lechuga, false) === "gone");
    check("marcado: sigue siendo el de entonces", toca(arroz, true) === "kept", toca(arroz, true));
    check("salvo que no pueda serlo: es otro, comprado después", toca(lechuga, true) === "renewed", toca(lechuga, true));
    check("estaba a cero y hay", toca(huevos, true) === "returned", toca(huevos, true));
    check("a cero y sin marcar no hay nada que decir", toca(huevos, false) === "nada", toca(huevos, false));
    const antes = hace(141);
    check(
      "lo que alguien ha cambiado mientras tanto no se toca, y se cuenta si dice lo contrario",
      toca(arroz, false, antes) === "conflicts" && toca(huevos, true, antes) === "conflicts" && toca(arroz, true, antes) === "nada" && toca(huevos, false, antes) === "nada",
      [toca(arroz, false, antes), toca(huevos, true, antes), toca(arroz, true, antes), toca(huevos, false, antes)],
    );
    const plan = planCatchUp([arroz, lechuga], [{ id: arroz.id, updatedAt: arroz.updatedAt, here: false }, { id: "otra", updatedAt: antes, here: false }], AHORA);
    check("de lo que no se ha contestado no se dice nada", plan.gone.length === 1 && Object.values(plan).flat().length === 1, plan);
  }

  console.log("\nLo marcado aguanta una llamada o un cambio de pestaña");
  {
    const leche = { id: "leche", updatedAt: hace(140), here: false };
    const sal = { id: "sal", updatedAt: hace(140), here: true };
    const raw = writeMarks({ leche: { here: true, seen: leche.updatedAt }, sal: { here: false, seen: sal.updatedAt } }, AHORA);
    const luego = readMarks(raw, AHORA + 3 * 3_600_000);
    check("al volver, cada cosa está como se dejó", isMarked(leche, luego) && !isMarked(sal, luego), luego);
    check("sin haber tocado nada, como la propone la app", !isMarked(leche, {}) && isMarked(sal, {}));
    const comprada = { ...leche, updatedAt: hace(0), here: true };
    const gastada = { ...sal, updatedAt: hace(0), here: false };
    check(
      "si alguien la ha cambiado entretanto, la marca de antes no vale",
      isMarked(comprada, readMarks(writeMarks({ leche: { here: false, seen: leche.updatedAt } }, AHORA), AHORA)) &&
        !isMarked(gastada, readMarks(writeMarks({ sal: { here: true, seen: sal.updatedAt } }, AHORA), AHORA)),
    );
    const vale = (r: string | null, ms = AHORA) => Object.keys(readMarks(r, ms)).length;
    check("al día siguiente ya no, ni con el reloj movido", vale(raw, AHORA + 23 * 3_600_000) === 2 && vale(raw, AHORA + 25 * 3_600_000) === 0 && vale(raw, AHORA - 25 * 3_600_000) === 0);
    check("y lo que no se entiende es no tener nada", [null, "", "{", "null", "7", '{"at":1}', `{"at":${AHORA},"marks":null}`, `{"at":${AHORA},"marks":3}`].every((r) => vale(r) === 0));

    const entra = (...horas: number[]) => isFirstDay(horas.map((h) => ({ updatedAt: hace(h / 24) })), AHORA);
    check("el primer día, con el inventario vacío o con lo que se acaba de añadir", entra() && entra(0) && entra(0, 3, 23));
    check("y pasado lo que aguanta lo marcado, ya no: no puede quedar nada a medias", !entra(25) && !entra(0, 25));
  }
}
