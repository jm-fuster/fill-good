import { ActionBar } from "@/components/layout/action-bar";
import { Button } from "@/components/ui/button";

/**
 * La barra de guardar lo que hay en casa. Mientras se marca, el botón dice los platos
 * que salen ya con ello: es lo que hace que apuntar la despensa sirva para algo ese
 * mismo minuto y no dentro de un mes.
 */
export function PantrySaveBar({
  label,
  news,
  disabled,
  saving,
  onSave,
  children,
}: {
  label: string;
  /** Los platos que salen (`dishesNews`), o null si aún no sale ninguno. */
  news: string | null;
  disabled?: boolean;
  saving: boolean;
  onSave: () => void;
  children?: React.ReactNode;
}) {
  return (
    <ActionBar>
      <Button
        size="lg"
        className="h-14 md:h-12"
        disabled={disabled}
        loading={saving}
        onClick={onSave}
      >
        <span className="flex flex-col items-center leading-tight">
          {label}
          {news ? (
            /* La clave la vuelve a animar cuando cambia la cuenta. Se lee aparte,
               en la región de abajo. */
            <span
              key={news}
              className="text-xs font-normal animate-in fade-in duration-200"
              aria-hidden
            >
              {news}
            </span>
          ) : null}
        </span>
      </Button>
      <p role="status" className="sr-only">
        {news}
      </p>
      {children}
    </ActionBar>
  );
}
