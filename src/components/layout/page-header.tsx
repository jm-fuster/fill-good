import { ArrowLeft } from "lucide-react";

import { cn } from "@/lib/utils";
import { LeaveLink } from "./leave-link";

/** El enlace «volver» de una cabecera. */
export function BackLink({
  href,
  label = "Volver",
  className,
}: {
  href: string;
  label?: string;
  className?: string;
}) {
  return (
    <LeaveLink
      href={href}
      className={cn(
        "mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground",
        className,
      )}
    >
      <ArrowLeft className="size-4" aria-hidden /> {label}
    </LeaveLink>
  );
}

export function PageHeader({
  title,
  description,
  action,
  avatar,
  backHref,
  backLabel,
  backClassName,
}: {
  title: string;
  /**
   * Texto bajo el título, o un control cuando la línea es accionable (en
   * /perfil es el selector de hogar).
   */
  description?: React.ReactNode;
  action?: React.ReactNode;
  /** Retrato a la izquierda del título; hoy solo lo usa /perfil. */
  avatar?: React.ReactNode;
  /** Si se indica, renderiza un enlace «volver» con flecha encima del título. */
  backHref?: string;
  backLabel?: string;
  /** Para esconderlo donde no haga falta (Perfil, que en escritorio tiene sitio propio). */
  backClassName?: string;
}) {
  return (
    <header className="mb-6">
      {backHref ? (
        <BackLink href={backHref} label={backLabel} className={backClassName} />
      ) : null}
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          {avatar}
          {/* `break-words`: un nombre largo sin espacios (el del hogar, el de una
              receta) ensancharía la página, y el móvil la aleja para que quepa. */}
          <div className="min-w-0 break-words">
            <h1 className="font-heading text-2xl font-semibold tracking-tight text-balance nivel:text-[30px] nivel:leading-[1.1] nivel:font-bold nivel:tracking-[-0.02em]">
              {title}
            </h1>
            {description ? (
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            ) : null}
          </div>
        </div>
        {action}
      </div>
    </header>
  );
}
