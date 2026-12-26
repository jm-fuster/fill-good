"use client";

import { useTransition } from "react";
import { Undo2 } from "lucide-react";
import { toast } from "sonner";

import { useLook } from "@/components/look-provider";
import { Button } from "@/components/ui/button";
import { safeAction } from "@/lib/action-error";
import { setLookAction } from "../actions";
import { SettingsControlRow } from "./settings-list";

/** Poner el aspecto anterior en este dispositivo, o quitarlo (ver `lib/look.ts`). */
export function LookSettingRow() {
  const classic = useLook() === "classic";
  const [pending, start] = useTransition();

  function toggle() {
    start(async () => {
      const result = await safeAction(
        setLookAction(classic ? "nivel" : "classic"),
        "No se pudo cambiar el aspecto.",
      );
      if (result.error) toast.error(result.error);
    });
  }

  return (
    <SettingsControlRow
      icon={Undo2}
      label="Aspecto anterior"
      hint="Los colores y los dibujos de antes. Solo en este dispositivo"
      control={
        <Button variant="outline" onClick={toggle} loading={pending}>
          {classic ? "Quitar" : "Poner"}
        </Button>
      }
    />
  );
}
