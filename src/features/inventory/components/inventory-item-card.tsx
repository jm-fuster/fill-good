"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Check, Minus, Plus, ShoppingCart } from "lucide-react";
import { toast } from "sonner";

import { safeAction } from "@/lib/action-error";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLook } from "@/components/look-provider";
import { ProductIcon } from "@/components/product-icon";
import { cn } from "@/lib/utils";
import { useSwipeAction } from "@/hooks/use-swipe-action";
import {
  contentTotalLabel,
  formatQuantity,
  formatQuantityValue,
  quantityStep,
  roundQuantity,
  stepLabel,
} from "@/lib/units";
import {
  addProductToListAction,
  removeProductFromListAction,
  restoreListItemAction,
} from "@/features/shopping-list/actions";
import type { Category, InventoryEntry } from "../queries";
import {
  DOUBTFUL_LABEL,
  DOUBTFUL_QUESTION,
  dueOf,
  getInventoryStatus,
} from "../status";
import { changeInventoryQuantityAction } from "../actions";
import { peakAfter, type PeakMemory } from "../level";
import {
  changedHere,
  latestPeak,
  latestQuantity,
  rememberQuantity,
} from "../quantity-store";
import { EditItemDrawer } from "./edit-item-drawer";
import { NivelItemCard } from "./nivel-item-card";

export function InventoryItemCard({
  entry,
  categories,
  householdChains = [],
  onList = false,
  pinned = false,
}: {
  entry: InventoryEntry;
  categories: Category[];
  /** Tiendas habituales del hogar: ordenan el selector de tienda preferida. */
  householdChains?: string[];
  /** El producto ya está en la lista de la compra activa. */
  onList?: boolean;
  /** El producto está en "Mis habituales" del usuario actual (E5). */
  pinned?: boolean;
}) {
  const look = useLook();
  // Nace con la cantidad más reciente conocida, no con la de los props: la
  // página no se revalida tras el stepper, así que al remontarse (chip de
  // estado, plegar una ubicación, buscar, volver a la página) los props traen
  // el número de la carga. Ver `quantity-store.ts`.
  const [qty, setQty] = useState(() => latestQuantity(entry));
  const propsKey = `${entry.quantity}|${entry.updatedAt}`;
  const [seenPropsKey, setSeenPropsKey] = useState(propsKey);
  // Lo más que ha habido, contando lo que se cambia aquí: es con lo que compara
  // Nivel (`level.ts`).
  const [peak, setPeak] = useState(() => latestPeak(entry));
  // Tocado aquí después de cargar: quien le suma o le resta lo tiene delante, así que
  // ya no hay que preguntar si sigue en casa.
  const [touched, setTouched] = useState(() => changedHere(entry));
  const [editing, setEditing] = useState(false);
  // «Está en la lista» lo sabe el servidor (`onList`), pero el botón lo cambia
  // sin recargar la página: este override manda hasta que llega un valor nuevo.
  // null = lo que diga el servidor.
  const [listOverride, setListOverride] = useState<boolean | null>(null);
  const [serverOnList, setServerOnList] = useState(onList);
  const [, startTransition] = useTransition();
  const [listBusy, startListWork] = useTransition();
  // Ref para que clics rápidos consecutivos acumulen (evita el closure obsoleto).
  const qtyRef = useRef(qty);
  const peakRef = useRef<PeakMemory>({ peak, plus: null });
  // Escrituras del stepper todavía en vuelo: mientras quede alguna, el número
  // optimista manda sobre lo que conteste el servidor.
  const pendingRef = useRef(0);

  // Sincroniza el estado local cuando llegan props nuevos (patrón de ajuste de
  // estado en render, no en efecto). Se queda con el más reciente de los dos.
  if (seenPropsKey !== propsKey) {
    setSeenPropsKey(propsKey);
    setQty(latestQuantity(entry));
    setPeak(latestPeak(entry));
    setTouched(changedHere(entry));
  }

  // Igual con la lista: cuando el servidor trae un valor nuevo manda él y el
  // override local se retira (si no, quitar aquí y volver a apuntarlo desde
  // `/lista` dejaría la tarjeta diciendo lo contrario de lo que hay).
  if (serverOnList !== onList) {
    setServerOnList(onList);
    setListOverride(null);
  }

  // El ref (para acumular clics rápidos) se sincroniza en un efecto, no en
  // render.
  useEffect(() => {
    if (pendingRef.current === 0) {
      const row = {
        id: entry.id,
        quantity: entry.quantity,
        updatedAt: entry.updatedAt,
        peak: entry.peak,
      };
      qtyRef.current = latestQuantity(row);
      peakRef.current = { peak: latestPeak(row), plus: null };
    }
  }, [entry.id, entry.quantity, entry.updatedAt, entry.peak]);

  /*
    Se manda el DELTA, no la cantidad final: el servidor lo aplica sobre lo que
    hay en la fila y contesta con lo que quedó. Mandando el número absoluto, uno
    calculado sobre una pantalla vieja pisaba la base (ver
    `changeInventoryQuantityAction`).
  */
  function changeBy(delta: number) {
    const next = Math.max(0, roundQuantity(qtyRef.current + delta));
    const applied = roundQuantity(next - qtyRef.current);
    if (applied === 0) return;
    peakRef.current = peakAfter(
      peakRef.current,
      qtyRef.current,
      next,
      Date.now(),
    );
    qtyRef.current = next;
    setQty(next);
    setPeak(peakRef.current.peak);
    setTouched(true);
    pendingRef.current += 1;
    startTransition(async () => {
      const result = await safeAction(
        changeInventoryQuantityAction(entry.id, applied),
        "No se pudo guardar la cantidad.",
      );
      pendingRef.current -= 1;
      if (result.error) {
        toast.error(result.error);
        // Se deshace solo ESTE toque: los que ya se guardaron siguen en la base.
        qtyRef.current = Math.max(0, roundQuantity(qtyRef.current - applied));
        setQty(qtyRef.current);
        peakRef.current = { peak: latestPeak(entry), plus: null };
        setPeak(peakRef.current.peak);
        setTouched(changedHere(entry));
        return;
      }
      if (result.quantity === undefined || !result.updatedAt) return;
      rememberQuantity(
        entry.id,
        result.quantity,
        result.updatedAt,
        peakRef.current.peak,
      );
      // Con la última escritura asentada, manda lo que dice el servidor: recoge
      // lo que cambió otro móvil o Alexa, y el recorte a 0.
      if (pendingRef.current === 0) {
        qtyRef.current = result.quantity;
        setQty(result.quantity);
      }
    });
  }

  // El botón y el interruptor se desactivan mientras la escritura viaja, pero el
  // gesto no tiene estado desactivado: sin esta guarda, deslizar y tocar dos
  // veces seguidas apuntaba el producto DOS veces, y el alta se fusiona con lo
  // que ya hay (L3), así que acababas con «2» en la lista sin haberlo pedido.
  function addToList() {
    if (listBusy) return;
    startListWork(async () => {
      const result = await safeAction(
        addProductToListAction(entry.productId),
        "No se pudo añadir a la lista.",
      );
      if (result?.error) {
        toast.error(result.error);
      } else {
        setListOverride(true);
        toast.success(`${entry.productName} en la lista de la compra`);
      }
    });
  }

  function removeFromList() {
    if (listBusy) return;
    startListWork(async () => {
      const result = await safeAction(
        removeProductFromListAction(entry.productId),
        "No se pudo quitar de la lista.",
      );
      if (result?.error) {
        // Lo más probable: ya está marcado en la compra. La tarjeta se queda
        // como está, porque «En la lista» sigue siendo verdad.
        toast.error(result.error);
        return;
      }
      setListOverride(false);
      const snapshot = result.deleted;
      toast(`${entry.productName} fuera de la lista`, {
        duration: 5000,
        // Deshacer restaura la fila tal cual (cantidad, posición y quién la
        // apuntó); volver a pulsar el botón añadiría una unidad y punto.
        action: snapshot
          ? {
              label: "Deshacer",
              onClick: () => {
                setListOverride(true);
                safeAction(
                  restoreListItemAction(snapshot),
                  "No se pudo deshacer.",
                ).then((res) => {
                  if (res?.error) {
                    toast.error(res.error);
                    setListOverride(false);
                  }
                });
              },
            }
          : undefined,
      });
    });
  }

  // La fila con la cantidad EN VIVO del stepper. Si al cargar la página estaba a
  // cero, su fecha y su «consumir pronto» eran de lo que se acabó, y lo que se
  // sume ahora nace sin ellos: es lo que escribe `changeInventoryQuantityAction`.
  const live: InventoryEntry = {
    ...entry,
    quantity: qty,
    peak: Math.max(peak, qty),
    unseenFor: touched ? null : entry.unseenFor,
    ...(entry.quantity > 0 ? {} : { expiryDate: null, useSoon: false }),
  };
  // Estado desde el helper compartido (misma clasificación que chips/página).
  const status = getInventoryStatus(live);
  const emptied = status.out;
  // Al vaciarse la fila, la caducidad y el "consumir pronto" se callan: los dos
  // hablan de comida que está en casa y aquí ya no hay nada que se eche a perder
  // ni que haya que gastar antes (el porqué largo, en `getInventoryStatus`, que
  // hace lo mismo para los chips y el orden). Se calla la fecha ENTERA, no solo
  // las dos urgentes: "Caduca en 5 días" al lado de "Agotado" es la misma
  // contradicción con otro color. La fecha no se borra —si ha sido un «−» de más,
  // vuelve a verse en cuanto el stepper suba de cero—, solo deja de gritar.
  // Y de lo que puede que ya no quede tampoco se pide que se gaste pronto.
  const useSoon = !emptied && !status.doubtful && live.useSoon;
  const due = emptied ? null : dueOf({ ...live, useSoon: false });
  // Lo que suele aguantar lo que no tiene fecha se dice solo cuando ya toca
  // gastarlo: «Aguanta unos 18 días» en cada tarjeta sería ruido, y está en la
  // ficha. Una fecha puesta a mano se ve siempre.
  const dueShown =
    due && (live.expiryDate !== null || due.state !== "ok") ? due : null;
  // El stepper existe para TODA unidad: a granel el paso es el de compra
  // (¼ kg, ½ l, 100 g/ml) en vez de 1, que en gramos no significaba nada.
  const step = quantityStep(entry.unit);
  const stepName = stepLabel(entry.unit);
  // Contenido total cuando el producto declara lo que trae cada unidad: "3 ud"
  // es lo que cuentas, "1,5 l" es lo que de verdad tienes en casa.
  const contentTotal = contentTotalLabel(
    qty,
    entry.unit,
    entry.contentSize !== null && entry.contentUnit !== null
      ? {
          size: entry.contentSize,
          unit: entry.contentUnit,
          estimate: entry.contentIsEstimate,
        }
      : null,
  );
  const inList = listOverride ?? onList;
  // El `aria-label` del botón SUSTITUYE a su contenido, así que todo lo que
  // dicen los badges (y el carrito) hay que repetirlo aquí o no existe para un
  // lector de pantalla: hasta ahora se oía «Editar leche, botón» y ni una
  // palabra de que estaba caducada. La cantidad no entra —el stepper ya la
  // anuncia en su propia región `aria-live`— y «en la lista» solo cuando queda
  // algo, porque en agotado lo dice el botón del pie con su propio texto. En
  // agotado se oye solo eso: la caducidad y el «consumir pronto» ya vienen
  // apagados de arriba, así que esta línea no puede desmentir a los badges.
  const stateLabel = [
    emptied ? "agotado" : null,
    status.doubtful ? DOUBTFUL_LABEL.toLowerCase() : null,
    dueShown?.label.toLowerCase(),
    status.low ? "quedan pocas" : null,
    useSoon ? "consumir pronto" : null,
    inList && !emptied ? "en la lista de la compra" : null,
  ]
    .filter(Boolean)
    .join(", ");

  // Deslizar la tarjeta a la DERECHA la apunta en la lista (o la quita), y lo
  // hace AL SOLTAR: sin botón que tocar después. Espejado respecto a `/lista`,
  // donde se arrastra a la izquierda para quitar: lo que se entrena comprando es
  // el reflejo, y el mismo movimiento no puede añadir aquí y borrar allí. El
  // atajo sirve sobre todo para lo que AÚN no se ha agotado —apuntar el café
  // cuando ves que queda poco—, y se usa en ráfaga bajando por la despensa, así
  // que un toque de confirmación por producto era la mitad del trabajo; lo peor
  // que puede pasar es apuntar algo de más, y eso se deshace con el mismo gesto.
  // Con ratón no existe: en escritorio esto se hace con el interruptor de la
  // ficha.
  const swipe = useSwipeAction(inList ? removeFromList : addToList, {
    direction: "right",
    instant: true,
  });
  const { armed, swipeProps, actionProps } = swipe;

  const drawer = (
    <EditItemDrawer
      entry={live}
      categories={categories}
      householdChains={householdChains}
      open={editing}
      onOpenChange={setEditing}
      pinned={pinned}
      onList={inList}
      onToggleList={(next) => (next ? addToList() : removeFromList())}
      listBusy={listBusy}
    />
  );

  if (look === "nivel") {
    return (
      <>
        <NivelItemCard
          entry={live}
          due={dueShown}
          low={status.low}
          doubtful={status.doubtful}
          useSoon={useSoon}
          inList={inList}
          listBusy={listBusy}
          stateLabel={stateLabel}
          swipe={swipe}
          onEdit={() => setEditing(true)}
          onStep={(direction) => changeBy(direction * step)}
          onToggleList={inList ? removeFromList : addToList}
        />
        {drawer}
      </>
    );
  }

  return (
    <>
      <div
        className="relative overflow-hidden rounded-xl"
        // Safari no recorta al border-radius del padre cuando un hijo usa
        // transform (bleed de las esquinas del fondo al deslizar); esta máscara
        // fuerza el clip correcto sin afectar a otros navegadores.
        style={{ WebkitMaskImage: "-webkit-radial-gradient(white, black)" }}
      >
        {/* Lo de detrás no es un fondo decorativo: es lo que va a pasar cuando
            sueltes. No se puede tocar (`inert`, lo pone el hook) ni lo anuncia un
            lector de pantalla, porque la acción está en el gesto y, con teclado o
            ratón, en el interruptor de la ficha. Rojo cuando quita, para que
            «rojo = fuera de la lista» signifique lo mismo aquí que en `/lista`.
            El icono es SIEMPRE el carrito, nunca una papelera: esto no borra el
            producto del inventario, solo lo saca de la lista de la compra, y una
            papelera en la tarjeta de un producto se lee como «bórralo». */}
        <button
          {...actionProps}
          className={cn(
            // Mismo formato que el botón de `/lista` (fila, texto e icono del
            // mismo tamaño): son el mismo gesto en dos pantallas.
            "absolute inset-y-0 left-0 flex items-center justify-center gap-1.5 text-sm font-medium",
            inList
              ? "bg-destructive text-destructive-foreground"
              : "bg-success text-success-foreground",
          )}
        >
          {/* Apagado mientras el gesto se queda corto y en tamaño completo en
              cuanto pasa el umbral: es lo que dice «suelta ya», a la vez que el
              tic en el dedo, para quien SÍ está mirando la pantalla. */}
          <span
            className={cn(
              "flex items-center gap-1.5 transition duration-150 motion-reduce:transition-none",
              armed ? "scale-105 opacity-100" : "scale-95 opacity-60",
            )}
          >
            <ShoppingCart className="size-4" aria-hidden />
            {inList ? "Quitar" : "A la lista"}
          </span>
        </button>
        {/* `h-full` es obligatorio, no cosmético: el ítem de la rejilla es ahora
            el envoltorio del gesto, y se estira a la altura de la fila (ver
            `InventorySection`). Sin esto, la tarjeta se queda en su alto de
            contenido y el botón —que sí ocupa el envoltorio entero— se ve por
            debajo: 24 px de verde asomando en toda tarjeta de una línea que
            comparta fila con una de dos. Además devuelve las tarjetas a la misma
            altura por fila, que es como se veían antes del gesto. */}
        <div className="h-full rounded-xl border bg-card" {...swipeProps}>
          {/* El stepper arriba y no centrado: los badges que no caben junto a la
              cantidad bajan de línea y son más anchos que su columna en móviles
              pequeños y con tres columnas. Centrado, le pisaban el botón. */}
          <div className="flex items-start gap-3 p-3">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="flex min-w-0 flex-1 items-start gap-3 text-left"
              aria-label={
                stateLabel
                  ? `Editar ${entry.productName}, ${stateLabel}`
                  : `Editar ${entry.productName}`
              }
            >
              {/* Icono del producto: grande, dentro de la tarjeta, arriba a la
                  izquierda (sin caja). Decorativo. */}
              <span className="relative flex shrink-0">
                <ProductIcon
                  slug={entry.productIcon}
                  name={entry.productName}
                  categoryIcon={entry.categoryIcon}
                  size={32}
                  className={cn(emptied && "opacity-50")}
                />
                {/* «Ya lo llevas apuntado», a la vista sin abrir la ficha.
                    Antes solo se sabía en agotado (el botón del pie) o abriendo
                    la ficha, así que recorriendo el inventario para hacer la
                    compra no había manera de ver qué habías apuntado ya: o lo
                    apuntabas dos veces (y L3 lo fusiona, o sea que acababas con
                    «2») o te ibas a `/lista` a comprobarlo.
                    Va anclado al icono, no en la fila de badges de abajo, por
                    dos motivos. Uno: ahí iba al FINAL de una fila de longitud
                    variable —cantidad, caducidad, quedan pocas, consumir
                    pronto—, así que cambiaba de sitio en cada tarjeta y bajando
                    por la rejilla no había dónde fijar la vista; en la esquina
                    del icono está siempre en el mismo punto. Y dos: esa fila
                    habla del estado del producto y estar en la lista no es un
                    estado suyo.
                    Relleno sólido (`bg-primary`), no un glifo a trazo de 14px,
                    que era lo de antes: entre badges de color y un icono de
                    producto a color, un contorno fino no se veía. Pero NO un
                    pill: `primary` es casi el mismo verde que `success`, así que
                    un pill verde con carrito se confundiría con el «caduca en 5
                    días» de al lado; un disco pegado al icono no se lee como uno
                    de esos.
                    El anillo lo separa de los colores del icono, y va en
                    `ring-card` —no `ring-background`—: la tarjeta no es del
                    color de la página, es más clara que ella en los dos temas
                    (y la diferencia se ve más en oscuro), así que con el token
                    de la página el anillo se notaría como un halo.
                    El carrito y el verde son los mismos que dicen «en la lista»
                    en el interruptor de la ficha y en el selector de `/lista`.
                    En agotado no se pinta: el botón del pie ya lo dice con
                    palabras a dos centímetros. Lo oye un lector de pantalla por
                    `stateLabel` (el `aria-label` del botón tapa lo de dentro, un
                    `sr-only` aquí no se leería). */}
                {inList && !emptied ? (
                  <span className="absolute -right-1 -bottom-1 flex size-[18px] items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-card">
                    <ShoppingCart className="size-3" aria-hidden />
                  </span>
                ) : null}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "block font-medium break-words line-clamp-2",
                    emptied && "text-muted-foreground",
                  )}
                >
                  {entry.productName}
                </span>
                <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  {/* Agotado NO va en la escala de caducidad. El tinte de esta
                      fila significa frescura —rojo caducado, ámbar caduca
                      pronto, verde le quedan días—, y «agotado» no es una fecha:
                      es que hay cero. Con el mismo ámbar que «caduca pronto» y
                      «consumir pronto», una tarjeta vacía se leía como comida a
                      punto de echarse a perder. Neutro (`outline`, que es lo que
                      el styleguide fija para sin stock) lo saca de la escala: se
                      distingue de los tres tintes por FORMA —borde y sin
                      relleno—, no por matiz, y acompaña al icono y al nombre,
                      que ya se apagan al vaciarse. Que hay que comprarlo lo dice
                      el botón del pie, que además se puede tocar. */}
                  {emptied ? (
                    <Badge variant="outline">Agotado</Badge>
                  ) : (
                    <span className="text-sm text-muted-foreground">
                      {formatQuantity(qty, entry.unit)}
                      {contentTotal ? ` · ${contentTotal}` : null}
                    </span>
                  )}
                  {dueShown ? (
                    <Badge
                      className={cn(
                        "border-transparent",
                        dueShown.state === "expired" &&
                          "bg-destructive/15 text-destructive",
                        dueShown.state === "soon" &&
                          "bg-warning/15 text-warning",
                        dueShown.state === "ok" && "bg-success/15 text-success",
                      )}
                    >
                      {dueShown.label}
                    </Badge>
                  ) : null}
                  {/* Neutro, como «Agotado»: no dice nada de su frescura. */}
                  {status.doubtful ? (
                    <Badge variant="outline">{DOUBTFUL_QUESTION}</Badge>
                  ) : null}
                  {status.low ? (
                    <Badge className="border-transparent bg-warning/15 text-warning">
                      Quedan pocas
                    </Badge>
                  ) : null}
                  {useSoon ? (
                    <Badge className="border-transparent bg-warning/15 text-warning">
                      Consumir pronto
                    </Badge>
                  ) : null}
                  {/* «En la lista» NO va aquí: es un chip anclado al icono del
                      producto (arriba). El porqué, allí. */}
                </span>
              </span>
            </button>

            <div className="flex shrink-0 items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                aria-label={`Quitar ${stepName} de ${entry.productName}`}
                onClick={() => changeBy(-step)}
                disabled={qty <= 0}
              >
                <Minus aria-hidden />
              </Button>
              <span
                className="min-w-8 text-center text-sm font-semibold tabular-nums"
                aria-live="polite"
              >
                {/* La key remonta solo el número: pequeño "pop" al cambiar sin
                    reemplazar la región aria-live. */}
                <span
                  key={qty}
                  className="inline-block animate-in zoom-in-50 duration-150"
                >
                  {formatQuantityValue(qty)}
                </span>
              </span>
              <Button
                variant="outline"
                size="icon"
                aria-label={`Añadir ${stepName} de ${entry.productName}`}
                onClick={() => changeBy(step)}
              >
                <Plus aria-hidden />
              </Button>
            </div>
          </div>

          {emptied ? (
            <div className="border-t p-2">
              {/* UN botón de dos estados: lo que apunta el producto es lo que lo
                  quita. «En la lista» era antes un rótulo muerto, así que un toque
                  por error solo se deshacía yéndose a `/lista` a buscarlo.
                  El rótulo dice lo que hay Y lo que hace el toque —igual que
                  «Cocinado · deshacer» del menú— en vez de un `aria-label` que
                  contradiga el texto visible (WCAG 2.5.3). */}
              <Button
                variant={inList ? "secondary" : "outline"}
                className="w-full"
                onClick={inList ? removeFromList : addToList}
                loading={listBusy}
                aria-pressed={inList}
              >
                {inList ? <Check aria-hidden /> : <ShoppingCart aria-hidden />}
                {inList ? "En la lista · quitar" : "Añadir a la lista"}
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      {drawer}
    </>
  );
}
