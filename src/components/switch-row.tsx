import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

/** Un interruptor con su rótulo; se marca tocando la fila entera. */
export function SwitchRow({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border px-2.5">
      <Label
        htmlFor={id}
        className="min-h-11 flex-1 flex-col items-start justify-center gap-0.5 py-1.5 font-normal"
      >
        {label}
        {hint ? (
          <span className="text-xs leading-normal text-muted-foreground">
            {hint}
          </span>
        ) : null}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
