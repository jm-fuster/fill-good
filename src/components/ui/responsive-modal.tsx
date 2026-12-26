"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import { tabbableIn, useFocusReturn } from "@/hooks/use-focus-return";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";

/**
 * Modal adaptativo (E11). En `< md` se presenta como bottom sheet (`Drawer` de
 * vaul, regla de AGENTS.md para móvil); en `≥ md` como diálogo centrado
 * (`Dialog` de Radix). Misma API de subcomponentes en ambos casos, así las
 * features nunca importan `Drawer`/`Dialog` directamente.
 *
 * La decisión Drawer↔Dialog usa `useMediaQuery`, válido aquí porque los modales
 * solo se abren tras una interacción (post-hidratación): no hay mismatch SSR.
 * El primitivo elegido se comparte por contexto para que Title/Description/Close
 * queden asociados al Root correcto (vaul y Radix tienen contextos distintos).
 */
const DESKTOP_MEDIA_QUERY = "(min-width: 768px)";

const ResponsiveModalContext = React.createContext(false);

function useIsDesktopModal() {
  return React.useContext(ResponsiveModalContext);
}

/**
 * Integra el botón «atrás» del navegador con el bottom sheet en móvil (E11): al
 * abrir un sheet controlado se empuja una entrada de historial; «atrás» la
 * consume y cierra el sheet en vez de navegar fuera. Cuando el sheet se cierra
 * por otra vía (botón, swipe, overlay) y nuestra entrada sigue en el tope, se
 * consume con `history.back()`.
 *
 * Solo actúa en la rama móvil (`enabled`) y solo para modales CONTROLADOS
 * (`open` definido); los no controlados (trigger declarativo) quedan fuera.
 *
 * Robustez frente al router de Next: cada apertura marca su entrada con un id
 * único en `history.state`. Si el usuario navega con el sheet abierto (Next
 * empuja su propio estado), al desmontar el tope ya no es nuestro id y NO se
 * llama a `back()`, así no se deshace la navegación. Limitación asumida: con
 * varios sheets anidados un único «atrás» puede cerrar más de uno (cada
 * instancia escucha `popstate`); es un caso raro y el cierre en cascada es
 * aceptable.
 */
function useHistoryDismiss({
  open,
  onOpenChange,
  enabled,
}: {
  open: boolean | undefined;
  onOpenChange: ((open: boolean) => void) | undefined;
  enabled: boolean;
}) {
  const onOpenChangeRef = React.useRef(onOpenChange);
  // Sincroniza la ref fuera de render (regla react-hooks/refs). Sin array de
  // deps: corre en cada commit, antes del efecto principal declarado debajo.
  React.useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });

  React.useEffect(() => {
    if (!enabled || open !== true || typeof window === "undefined") return;

    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `sheet-${performance.now()}`;
    window.history.pushState({ fgSheetId: id }, "");
    // Huella de la entrada recién empujada, por si Next le borra la marca: al
    // completar una navegación suave —y la revalidación de una Server Action lo
    // es— reescribe `history.state` SIN conservar el estado propio
    // (`preserveCustomHistoryState: false`), así que `fgSheetId` desaparece con
    // el sheet abierto. Entonces el cierre por botón no reconocía su entrada, no
    // la consumía y quedaba huérfana: el siguiente «atrás» no hacía nada visible.
    const pushedHref = window.location.href;
    const pushedLength = window.history.length;
    let poppedByUser = false;

    const onPop = () => {
      poppedByUser = true;
      onOpenChangeRef.current?.(false);
    };
    window.addEventListener("popstate", onPop);

    return () => {
      window.removeEventListener("popstate", onPop);
      // Cerrado por botón/swipe/overlay: si NUESTRA entrada sigue en el tope, la
      // consumimos. Si el usuario navegó, el tope es otro estado → no tocamos nada.
      // La entrada es nuestra si conserva la marca, o si la perdió pero ni la URL
      // ni la longitud del historial han cambiado desde que la empujamos (Next
      // la REEMPLAZÓ al revalidar; una navegación de verdad cambia una de las
      // dos). Otro sheet encima tendría su propia entrada y cambiaría la longitud.
      const state = window.history.state as { fgSheetId?: string } | null;
      const ours =
        state?.fgSheetId === id ||
        (state?.fgSheetId === undefined &&
          window.location.href === pushedHref &&
          window.history.length === pushedLength);
      if (!poppedByUser && ours) {
        window.history.back();
      }
    };
  }, [open, enabled]);
}

function ResponsiveModal({
  children,
  ...props
}: React.ComponentProps<typeof Drawer>) {
  const liveIsDesktop = useMediaQuery(DESKTOP_MEDIA_QUERY);

  /*
    La variante se decide AL ABRIR y no cambia hasta cerrar. Girar el móvil con
    un sheet abierto cruza el breakpoint (en horizontal pasa de 768 px), y con la
    variante en vivo el árbol saltaba de Drawer a Dialog: todo lo de dentro se
    remontaba y se perdía lo que estuvieras escribiendo, y de paso se apagaba y
    encendía la integración con el historial a mitad. Solo en modales
    controlados (`open` definido), que son los que sabemos cuándo abren.
  */
  const [frozenIsDesktop, setFrozenIsDesktop] = React.useState<boolean | null>(
    null,
  );
  if (props.open === true && frozenIsDesktop === null) {
    setFrozenIsDesktop(liveIsDesktop);
  } else if (props.open !== true && frozenIsDesktop !== null) {
    setFrozenIsDesktop(null);
  }
  const isDesktop =
    props.open === true && frozenIsDesktop !== null
      ? frozenIsDesktop
      : liveIsDesktop;

  // Atrás cierra el sheet en móvil (rama Drawer). En escritorio no se toca: Radix
  // Dialog ya cierra con Escape y no debe interferir con el historial.
  useHistoryDismiss({
    open: props.open,
    onOpenChange: props.onOpenChange,
    enabled: !isDesktop,
  });

  if (isDesktop) {
    // Radix Dialog solo consume estas props; las exclusivas de vaul
    // (repositionInputs, direction, dismissible…) se ignoran en esta rama.
    const { open, defaultOpen, onOpenChange, modal } = props;
    return (
      <ResponsiveModalContext.Provider value={true}>
        <Dialog
          open={open}
          defaultOpen={defaultOpen}
          onOpenChange={onOpenChange}
          modal={modal}
        >
          {children}
        </Dialog>
      </ResponsiveModalContext.Provider>
    );
  }

  return (
    <ResponsiveModalContext.Provider value={false}>
      {/* `repositionInputs={false}`: la colocación con el teclado abierto la
          llevamos nosotros con CSS vars (ver useKeyboardInset, donde está el
          por qué). La de vaul escribía alto y posición en línea sobre el sheet
          y lo dejaba cortado o subido fuera de la pantalla. */}
      <Drawer repositionInputs={false} {...props}>
        {children}
      </Drawer>
    </ResponsiveModalContext.Provider>
  );
}

function ResponsiveModalTrigger(
  props: React.ComponentProps<typeof DrawerTrigger>,
) {
  const isDesktop = useIsDesktopModal();
  const Comp = isDesktop ? DialogTrigger : DrawerTrigger;
  return <Comp {...props} />;
}

function ResponsiveModalClose(props: React.ComponentProps<typeof DrawerClose>) {
  const isDesktop = useIsDesktopModal();
  const Comp = isDesktop ? DialogClose : DrawerClose;
  return <Comp {...props} />;
}

/**
 * Mide el teclado mientras el sheet está en pantalla. Va DENTRO del contenido y
 * no en `ResponsiveModalContent` a propósito: ese componente se renderiza esté
 * el modal abierto o cerrado (una pantalla de inventario monta uno por tarjeta),
 * mientras que su contenido solo existe en el portal cuando está abierto. Así se
 * escucha el visual viewport en un único sitio y solo cuando hace falta.
 */
function KeyboardInsetTracker() {
  useKeyboardInset();
  return null;
}

function ResponsiveModalContent({
  className,
  overlayClassName,
  children,
  noDrag,
}: {
  className?: string;
  /**
   * Ajusta el overlay del modal. Necesario cuando el modal se abre sobre un
   * contenedor a pantalla completa con z-index propio (p. ej. el modo compra),
   * para elevar overlay y contenido por encima de él.
   */
  overlayClassName?: string;
  children?: React.ReactNode;
  /**
   * Desactiva el arrastre del bottom sheet DENTRO del contenido. Necesario
   * cuando el contenido tiene su propio arrastre vertical (reordenar filas): sin
   * esto, arrastrar una fila arrastraría el sheet y lo cerraría. Se sigue
   * pudiendo cerrar por el asa de arriba, el overlay y «atrás». Sin efecto en la
   * rama de escritorio (el diálogo no se arrastra).
   */
  noDrag?: boolean;
}) {
  const isDesktop = useIsDesktopModal();
  // Al cerrar, el foco vuelve a lo que abrió el panel.
  const { onOpenAutoFocus, onCloseAutoFocus } = useFocusReturn();

  function handleOpenAutoFocus(event: Event) {
    onOpenAutoFocus();
    const panel = event.target as HTMLElement;
    if (!isDesktop) {
      // vaul deja el foco fuera para que el primer campo no abra el teclado, y
      // así el tabulador —y el lector de pantalla— seguían por la página de
      // detrás. En el propio panel no abre nada, y se lee su título.
      event.preventDefault();
      panel.focus({ preventScroll: true });
      return;
    }
    // Radix enfoca el primer control, y en una confirmación ese es el botón
    // rojo: dejar pulsado Intro la abría y la aceptaba. Se pasa al siguiente.
    const [first, ...rest] = tabbableIn(panel);
    if (first?.dataset.variant !== "destructive") return;
    event.preventDefault();
    rest.find((control) => control.dataset.variant !== "destructive")?.focus();
  }

  if (isDesktop) {
    // El ancho lo da DialogContent; p-0 para que header/form/footer controlen
    // el padding igual que en la rama Drawer, y scroll interno si es alto.
    return (
      <DialogContent
        className={cn(
          "flex max-h-[85vh] flex-col gap-0 overflow-y-auto p-0 sm:max-w-lg",
          className,
        )}
        data-modal-scroll=""
        overlayClassName={overlayClassName}
        onOpenAutoFocus={handleOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {children}
      </DialogContent>
    );
  }

  return (
    <DrawerContent
      className={cn("outline-none", className)}
      overlayClassName={overlayClassName}
      onOpenAutoFocus={handleOpenAutoFocus}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <KeyboardInsetTracker />
      {/* El scroll interno se estira hasta el alto del sheet y NO se pone un
          alto propio: con uno mayor que el del sheet (que es lo que había, 85 vs
          80 del viewport) el final del contenido —los botones del formulario—
          se dibujaba por debajo del borde inferior, fuera de la pantalla y sin
          forma de llegar a él. `overscroll-contain` evita que al llegar al final
          el gesto se propague a la página de detrás. */}
      <div
        data-modal-scroll=""
        data-vaul-no-drag={noDrag ? "" : undefined}
        className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col overflow-y-auto overscroll-contain"
      >
        {children}
      </div>
    </DrawerContent>
  );
}

/**
 * Al pasar de una vista a otra dentro del mismo panel: el foco entra en la nueva
 * —el botón que la abrió ya no está, y se quedaba en ninguna parte— y el panel
 * vuelve arriba del todo. Con enfocarla no basta: el navegador no mueve nada si ya
 * asoma, y en un móvil pequeño se entraba a media vista, con el título tapado.
 *
 * Recibe el contenedor de la vista (`tabIndex={-1}`) y no su primer control, que
 * puede ser el botón rojo o un campo que abre el teclado.
 */
function enterModalView(view: HTMLElement | null) {
  view?.focus({ preventScroll: true });
  view?.closest("[data-modal-scroll]")?.scrollTo(0, 0);
}

function ResponsiveModalHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const isDesktop = useIsDesktopModal();
  // En móvil se conserva el DrawerHeader (centrado en el bottom sheet); en
  // escritorio, cabecera alineada a la izquierda como un diálogo.
  if (isDesktop) {
    return (
      <div
        data-slot="responsive-modal-header"
        className={cn("flex flex-col gap-1 p-4 text-left", className)}
        {...props}
      />
    );
  }
  return <DrawerHeader className={className} {...props} />;
}

function ResponsiveModalFooter({
  className,
  sticky,
  ...props
}: React.ComponentProps<"div"> & {
  /**
   * Fija las acciones al fondo del panel: en formularios largos, guardar y
   * eliminar quedan siempre a la vista y el contenido scrollea por detrás. El
   * `-mx-4` da fondo y separador de borde a borde, y asume el patrón de los
   * paneles de la app (footer dentro de un `<form>` con `px-4`).
   */
  sticky?: boolean;
}) {
  // Mismo layout apilado en ambos (botones a ancho completo, táctiles).
  return (
    <div
      data-slot="responsive-modal-footer"
      className={cn(
        "mt-auto flex flex-col gap-2 p-4",
        sticky && "sticky bottom-0 -mx-4 border-t bg-popover px-4",
        className,
      )}
      {...props}
    />
  );
}

function ResponsiveModalTitle(
  props: React.ComponentProps<typeof DrawerTitle>,
) {
  const isDesktop = useIsDesktopModal();
  const Comp = isDesktop ? DialogTitle : DrawerTitle;
  return <Comp {...props} />;
}

function ResponsiveModalDescription(
  props: React.ComponentProps<typeof DrawerDescription>,
) {
  const isDesktop = useIsDesktopModal();
  const Comp = isDesktop ? DialogDescription : DrawerDescription;
  return <Comp {...props} />;
}

export {
  ResponsiveModal,
  ResponsiveModalTrigger,
  ResponsiveModalContent,
  ResponsiveModalHeader,
  ResponsiveModalFooter,
  ResponsiveModalTitle,
  ResponsiveModalDescription,
  ResponsiveModalClose,
  enterModalView,
};
