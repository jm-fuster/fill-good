"use client";

import { useId } from "react";
import { Minus, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { DietStyle, MenuGoal, MenuPrefs } from "../queries";

const GOAL_OPTIONS: { value: MenuGoal; label: string; hint: string }[] = [
  { value: "balanced", label: "Equilibrado", hint: "Variado y sano" },
  { value: "light", label: "Ligero", hint: "Platos y cenas suaves" },
  { value: "muscle", label: "Proteico", hint: "Más proteína en cada plato" },
  { value: "gain", label: "Energético", hint: "Raciones contundentes" },
];

const DIET_OPTIONS: { value: DietStyle; label: string }[] = [
  { value: "omnivore", label: "De todo" },
  { value: "vegetarian", label: "Vegetariano" },
  { value: "vegan", label: "Vegano" },
  { value: "gluten_free", label: "Sin gluten" },
];

/** Las que admite la base. */
const MAX_SERVINGS = 12;

/** Lo que se pregunta la primera vez (`HowYouEat`). */
export type EatingState = {
  servings: number;
  dietStyle: DietStyle;
  avoidText: string;
};

/** Y lo que se añade en «Ajustes del menú». */
export type FormState = EatingState & {
  goal: MenuGoal;
  planBreakfast: boolean;
  checkinEnabled: boolean;
};

export function toState(prefs: MenuPrefs): FormState {
  return {
    goal: prefs.goal,
    dietStyle: prefs.dietStyle,
    avoidText: prefs.avoidText ?? "",
    servings: prefs.servings,
    planBreakfast: prefs.planBreakfast,
    checkinEnabled: prefs.checkinEnabled,
  };
}

/** Lo que se dice al guardarlas, con lo que la app no va a poder comprobar. */
export function prefsSaved(done: string, note?: string) {
  toast.success(done, note ? { description: note, duration: 9000 } : undefined);
}

/** Para cuántos se cocina. De uno en uno: son números de una cifra. */
export function ServingsField({
  value,
  onChange,
}: {
  value: number;
  onChange: (next: number) => void;
}) {
  const label = useId();
  return (
    <div
      role="group"
      aria-labelledby={label}
      className="flex items-center justify-between gap-3"
    >
      <span id={label} className="text-sm font-medium">
        ¿Para cuántos se cocina?
      </span>
      <div className="flex shrink-0 items-center">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Uno menos"
          onClick={() => onChange(value - 1)}
          disabled={value <= 1}
        >
          <Minus aria-hidden />
        </Button>
        <span
          aria-live="polite"
          className="min-w-11 text-center text-lg font-semibold tabular-nums"
        >
          {/* La clave remonta solo el número: un «pop» sin cambiar la región. */}
          <span
            key={value}
            className="inline-block animate-in zoom-in-50 duration-150"
          >
            {value}
          </span>
        </span>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Uno más"
          onClick={() => onChange(value + 1)}
          disabled={value >= MAX_SERVINGS}
        >
          <Plus aria-hidden />
        </Button>
      </div>
    </div>
  );
}

export function DietField({
  value,
  onChange,
}: {
  value: DietStyle;
  onChange: (next: DietStyle) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">Estilo de dieta</legend>
      <div className="grid grid-cols-2 gap-2">
        {DIET_OPTIONS.map((opt) => {
          const active = value === opt.value;
          return (
            <Button
              key={opt.value}
              type="button"
              variant={active ? "default" : "outline"}
              aria-pressed={active}
              onClick={() => onChange(opt.value)}
            >
              {opt.label}
            </Button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function AvoidField({
  value,
  onChange,
  note,
}: {
  value: string;
  onChange: (next: string) => void;
  /** Qué de lo que se evita no se puede comprobar, si algo. */
  note?: string | null;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Evitar ingredientes</Label>
      <Textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={300}
        placeholder="p. ej. cilantro, marisco, hígado"
        aria-describedby={`${id}-help`}
      />
      <div
        id={`${id}-help`}
        className="flex flex-col gap-1 text-xs text-pretty text-muted-foreground"
      >
        <p>
          Si un plato de la IA lleva algo de esto, lo cambiamos por otro, y en las
          recetas te avisamos. Miramos el nombre de los ingredientes, así que no es
          una garantía frente a alergias o intolerancias.
        </p>
        {note ? <p>{note}</p> : null}
      </div>
    </div>
  );
}

/** Los campos de «Ajustes del menú». */
export function PrefsFields({
  state,
  onChange,
  avoidNote,
}: {
  state: FormState;
  onChange: (next: FormState) => void;
  avoidNote?: string | null;
}) {
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    onChange({ ...state, [key]: value });

  return (
    <div className="flex flex-col gap-4">
      {/* Objetivo (radio-cards) */}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Objetivo del menú</legend>
        <div className="grid grid-cols-2 gap-2">
          {GOAL_OPTIONS.map((opt) => {
            const active = state.goal === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => set("goal", opt.value)}
                className={cn(
                  "flex min-h-11 flex-col items-start gap-0.5 rounded-lg border p-3 text-left transition-colors",
                  active
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "hover:bg-muted",
                )}
              >
                <span className="text-sm font-medium">{opt.label}</span>
                <span className="text-xs text-muted-foreground">{opt.hint}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <DietField
        value={state.dietStyle}
        onChange={(dietStyle) => set("dietStyle", dietStyle)}
      />

      <ServingsField
        value={state.servings}
        onChange={(servings) => set("servings", servings)}
      />

      {/* Desayuno */}
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="prefs-breakfast" className="flex-1">
          Planificar también el desayuno
        </Label>
        <Switch
          id="prefs-breakfast"
          checked={state.planBreakfast}
          onCheckedChange={(v) => set("planBreakfast", v)}
        />
      </div>

      {/*
        Repaso de platos pasados (R3). El apagador vive aquí y NO en Ajustes >
        Notificaciones: esa página promete avisos en el dispositivo sin abrir la
        app y guarda sus preferencias por suscripción push; esto es una
        preferencia del hogar sobre lo que ocurre DENTRO de la app.
      */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="prefs-checkin" className="flex-1">
            Repaso de platos pasados
          </Label>
          <Switch
            id="prefs-checkin"
            checked={state.checkinEnabled}
            onCheckedChange={(v) => set("checkinEnabled", v)}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Te preguntamos si llegaste a cocinar lo planificado cuando vuelvas a la
          app. Marcar un plato como cocinado descuenta sus ingredientes del
          inventario.
        </p>
      </div>

      <AvoidField
        value={state.avoidText}
        onChange={(avoidText) => set("avoidText", avoidText)}
        note={avoidNote}
      />
    </div>
  );
}
