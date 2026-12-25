"use client";

import { useTransition } from "react";
import { GlassWater } from "lucide-react";
import { toast } from "sonner";

import { useLook } from "@/components/look-provider";
import { Button } from "@/components/ui/button";
import { safeAction } from "@/lib/action-error";
import { setLookAction } from "../actions";
import { SettingsControlRow } from "./settings-list";

/** Encender o apagar la identidad nueva en este dispositivo (ver `lib/look.ts`). */
export function LookSettingRow() {
  const nivel = useLook() === "nivel";
  const [pending, start] = useTransition();

  function toggle() {
    start(async () => {
      const result = await safeAction(
        setLookAction(nivel ? "classic" : "nivel"),
        "No se pudo cambiar el aspecto.",
      );
      if (result.error) toast.error(result.error);
    });
  }

  return (
    <SettingsControlRow
      icon={GlassWater}
      label="Aspecto Nivel"
      hint="La imagen nueva, a prueba. Solo cambia en este dispositivo"
      control={
        <Button
          variant={nivel ? "outline" : "default"}
          onClick={toggle}
          loading={pending}
        >
          {nivel ? "Quitar" : "Probar"}
        </Button>
      }
    />
  );
}
