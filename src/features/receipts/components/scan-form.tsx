"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Camera, LoaderCircle, ScanLine, Upload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { compressImage } from "@/lib/image";
import {
  SHARE_CACHE,
  SHARE_ERROR_COOKIE,
  SHARE_KEY,
} from "@/lib/share-target";
import { MAX_TICKET_BYTES, TICKET_TOO_BIG } from "../limits";
import {
  reviewHref,
  useReadTicket,
  useResumeTicket,
  useTicketPhase,
  useTicketRead,
} from "../ticket-reading";

// El escáner solo se descarga cuando alguien lo abre: arrastra el visor, la
// detección de bordes y la rectificación, que no hacen falta para subir un PDF.
const DocumentScanner = dynamic(
  () => import("./document-scanner").then((mod) => mod.DocumentScanner),
  { ssr: false },
);

/** ¿Es un archivo que la IA puede leer (imagen o PDF)? */
function isSupported(file: File) {
  return file.type.startsWith("image/") || file.type === "application/pdf";
}

export function ScanForm({
  reading,
}: {
  /** El ticket que ya se estaba leyendo al abrir la página, si lo hay. */
  reading: string | null;
}) {
  const router = useRouter();
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const readTicket = useReadTicket();
  const resuming = useResumeTicket(reading);
  const phase = useTicketPhase();
  /** Comprimiendo la foto, antes de mandarla. */
  const [preparing, setPreparing] = useState(false);
  /** Ya leído, camino de la revisión. */
  const [leaving, setLeaving] = useState(false);
  const pending = preparing || leaving || resuming || phase !== null;
  const [dragActive, setDragActive] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  /** El botón principal del móvil: el foco vuelve a él al cerrar el escáner. */
  const primaryRef = useRef<HTMLButtonElement>(null);
  // Tras el cierre: el botón puede ser otro («Hacer foto al ticket» si falló la
  // cámara), así que se espera a que React lo pinte antes de enfocarlo.
  function restoreFocus() {
    requestAnimationFrame(() => primaryRef.current?.focus());
  }
  // La cámara falló (permiso denegado, sin cámara…): se ofrece la foto normal.
  const [cameraBlocked, setCameraBlocked] = useState(false);

  useTicketRead((receiptId) => {
    setLeaving(true);
    router.push(reviewHref(receiptId));
  });

  function send(ticket: File) {
    if (ticket.size > MAX_TICKET_BYTES) toast.error(TICKET_TOO_BIG);
    else void readTicket(ticket);
  }

  async function handleFile(file: File) {
    setPreparing(true);
    try {
      send(
        file.type.startsWith("image/")
          ? new File([await compressImage(file)], "ticket.jpg", {
              type: "image/jpeg",
            })
          : file,
      );
    } catch {
      toast.error("No se pudo procesar el archivo.");
    } finally {
      setPreparing(false);
    }
  }

  /*
    Ticket compartido desde otra app (Web Share Target). El service worker lo
    deja en la caché y redirige aquí con `?compartido=1`; se recoge UNA vez
    (se borra al leerlo) y entra por `handleFile`, o sea comprimido y con la
    orientación aplicada, como cualquier foto. El route handler de reserva
    (sin service worker) no llega aquí con archivo: deja su error en una
    cookie de un minuto, que se enseña y se borra.
  */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const errorCookie = document.cookie
        .split("; ")
        .find((c) => c.startsWith(`${SHARE_ERROR_COOKIE}=`));
      if (errorCookie) {
        document.cookie = `${SHARE_ERROR_COOKIE}=; path=/escanear; max-age=0`;
        toast.error(decodeURIComponent(errorCookie.split("=")[1] ?? ""));
      }

      const flag = new URLSearchParams(window.location.search).get("compartido");
      if (!flag) return;
      router.replace("/escanear");
      if (flag !== "1" || typeof caches === "undefined") {
        toast.error("No llegó ningún archivo al compartir. Súbelo desde aquí.");
        return;
      }
      try {
        const cache = await caches.open(SHARE_CACHE);
        const res = await cache.match(SHARE_KEY);
        // Antes de borrar: en desarrollo React monta el efecto dos veces, y el
        // primero no debe llevarse el archivo que va a recoger el segundo.
        if (cancelled) return;
        await cache.delete(SHARE_KEY);
        if (!res) {
          toast.error("No llegó ningún archivo al compartir. Súbelo desde aquí.");
          return;
        }
        const blob = await res.blob();
        const name = decodeURIComponent(res.headers.get("x-filename") ?? "ticket");
        const file = new File([blob], name, { type: blob.type });
        if (!isSupported(file)) {
          toast.error("Formato no válido. Comparte una imagen o un PDF.");
          return;
        }
        await handleFile(file);
      } catch {
        toast.error("No se pudo abrir el ticket compartido.");
      }
    })();
    return () => {
      cancelled = true;
    };
    // Solo al montar: el archivo compartido se recoge una vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pegar (Ctrl/Cmd+V) una imagen del portapapeles: en escritorio es lo natural
  // cuando el ticket llega por email y se hace una captura. Solo actúa si hay un
  // archivo válido y no hay ya un análisis en curso.
  const pasted = useEffectEvent((event: ClipboardEvent) => {
    if (pending) return;
    const file = Array.from(event.clipboardData?.files ?? []).find(isSupported);
    if (!file) return;
    event.preventDefault();
    void handleFile(file);
  });
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => pasted(event);
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  function handleDrop(event: React.DragEvent) {
    event.preventDefault();
    setDragActive(false);
    if (pending) return;
    const files = Array.from(event.dataTransfer.files);
    const file = files.find(isSupported);
    if (file) void handleFile(file);
    else if (files.length > 0)
      toast.error("Formato no válido. Arrastra una imagen o un PDF.");
  }

  function handleScannerCapture(file: File) {
    setScannerOpen(false);
    // El recorte ya sale enderezado y con el lado mayor a 1600 px, igual que
    // `compressImage`. Pasarlo otra vez por ahí solo añadiría una segunda
    // compresión JPEG, y lo que se pierde son los bordes del texto — justo lo
    // que la IA tiene que leer.
    send(file);
  }

  function handleScannerUnavailable(reason: string) {
    setScannerOpen(false);
    setCameraBlocked(true);
    toast.info(reason);
    restoreFocus();
  }

  function handleScannerCancel() {
    setScannerOpen(false);
    restoreFocus();
  }

  if (pending) {
    // Hasta que no ha salido entero, irse lo corta. Después, ya no.
    const sending = preparing || phase === "sending";
    return (
      // role="status": el formulario desaparece y esto ocupa su sitio; sin él el
      // lector de pantalla no se enteraba de que el ticket ya se está leyendo.
      <div
        role="status"
        className="flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-16 text-center"
      >
        <LoaderCircle className="size-8 animate-spin text-primary" aria-hidden />
        <p className="mt-4 font-medium">
          {sending ? "Subiendo el ticket…" : "Leyendo el ticket…"}
        </p>
        <p className="mt-1 max-w-xs text-sm text-balance text-muted-foreground">
          {sending
            ? "No cierres la app hasta que termine de subir."
            : "Puede tardar medio minuto. Mientras, puedes seguir usando la app: te avisamos al acabar."}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
        }}
      />
      <input
        ref={fileRef}
        type="file"
        accept="image/*,application/pdf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
        }}
      />

      {/* Móvil (< md): el escáner es la vía natural. Recorta y endereza el
          ticket antes de subirlo, que es lo que mejora la lectura de la IA. Si
          la cámara no está disponible se cae a la foto del sistema. */}
      <div className="flex flex-col gap-3 md:hidden">
        {cameraBlocked ? (
          <Button
            ref={primaryRef}
            size="lg"
            onClick={() => cameraRef.current?.click()}
          >
            <Camera aria-hidden />
            Hacer foto al ticket
          </Button>
        ) : (
          <Button ref={primaryRef} size="lg" onClick={() => setScannerOpen(true)}>
            <ScanLine aria-hidden />
            Escanear ticket
          </Button>
        )}
        <Button
          size="lg"
          variant="outline"
          onClick={() => fileRef.current?.click()}
        >
          <Upload aria-hidden />
          Subir imagen o PDF
        </Button>
      </div>

      {/* Escritorio (≥ md): arrastrar y soltar, clic o pegar. No se ofrece el
          escáner porque la webcam de un portátil no encuadra un ticket con
          dignidad, y `capture` degrada a un selector de archivos igual que
          "subir". */}
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={cn(
          "hidden min-h-56 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors md:flex",
          "outline-none hover:border-primary/60 hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
          dragActive ? "border-primary bg-primary/5" : "border-border",
        )}
      >
        <Upload className="size-8 text-muted-foreground" aria-hidden />
        <span className="font-medium">
          Arrastra aquí una imagen o PDF, o haz clic para elegir
        </span>
        <span className="text-sm text-muted-foreground">
          También puedes pegar una captura con Ctrl/Cmd + V
        </span>
      </button>

      <p className="text-sm text-muted-foreground">
        Si el ticket es largo o está arrugado, súbelo escaneado en PDF: se lee
        mejor.
      </p>

      {scannerOpen ? (
        <DocumentScanner
          onCapture={handleScannerCapture}
          onCancel={handleScannerCancel}
          onUnavailable={handleScannerUnavailable}
          onError={(message) => toast.error(message)}
        />
      ) : null}
    </div>
  );
}
