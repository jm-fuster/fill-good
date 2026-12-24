"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { joinHouseholdAction, switchHouseholdAction } from "../actions";
import { useHouseholdForm } from "../use-household-form";

/** Aceptar una invitación con la sesión abierta: el código ya viene en el enlace. */
export function JoinHouseholdForm({
  code,
  defaultName,
}: {
  code: string;
  defaultName: string;
}) {
  const { form, error, pending } = useHouseholdForm(
    joinHouseholdAction,
    "No has podido unirte al hogar.",
  );

  return (
    <form {...form} className="flex flex-col gap-4">
      <input type="hidden" name="code" value={code} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="join-name">
          Tu nombre <span className="text-muted-foreground">(opcional)</span>
        </Label>
        <Input
          id="join-name"
          name="displayName"
          maxLength={80}
          autoComplete="given-name"
          defaultValue={defaultName}
          placeholder="Cómo te verán los demás"
        />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" loading={pending}>
        Unirme al hogar
      </Button>
    </form>
  );
}

/**
 * Para quien abre la invitación de otro de sus hogares: lo pone y va a su lista.
 * Es un formulario y no un botón con `onClick` porque un enlace de WhatsApp carga
 * en frío, y React guarda los formularios enviados antes de despertar la página;
 * los clics, no.
 */
export function OpenHouseholdList({ householdId }: { householdId: string }) {
  const { form, error, pending } = useHouseholdForm(
    () => switchHouseholdAction(householdId, "/lista"),
    "No se pudo cambiar de hogar.",
  );

  return (
    <form {...form} className="flex flex-col gap-4">
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" loading={pending}>
        Abrir su lista
      </Button>
    </form>
  );
}
