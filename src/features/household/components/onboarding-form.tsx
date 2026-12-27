"use client";

import { House, LogIn } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { createHouseholdAction, joinHouseholdAction } from "../actions";
import { useHouseholdForm } from "../use-household-form";

export function OnboardingForm({
  homeName,
  yourName,
}: {
  /** Con qué nombre se propone el hogar nuevo, si se propone alguno. */
  homeName?: string;
  /** El nombre de quien entra, si se sabe. */
  yourName?: string | null;
}) {
  const create = useHouseholdForm(
    createHouseholdAction,
    "No se pudo crear el hogar.",
  );
  const join = useHouseholdForm(
    joinHouseholdAction,
    "No has podido unirte al hogar.",
  );

  return (
    <Tabs defaultValue="create" className="w-full">
      <TabsList className="grid w-full grid-cols-2">
        <TabsTrigger value="create">Crear hogar</TabsTrigger>
        <TabsTrigger value="join">Unirme</TabsTrigger>
      </TabsList>

      <TabsContent value="create">
        <form {...create.form} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="create-name">Nombre del hogar</Label>
            <Input
              id="create-name"
              name="name"
              required
              maxLength={80}
              autoComplete="off"
              defaultValue={homeName}
              placeholder="p. ej. Casa de los Molina"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="create-display">
              Tu nombre{" "}
              <span className="text-muted-foreground">(opcional)</span>
            </Label>
            <Input
              id="create-display"
              name="displayName"
              maxLength={80}
              autoComplete="off"
              defaultValue={yourName ?? undefined}
              placeholder="Cómo te verán los demás"
            />
          </div>
          {create.error ? (
            <p role="alert" className="text-sm text-destructive">
              {create.error}
            </p>
          ) : null}
          <Button type="submit" size="lg" disabled={create.pending}>
            <House aria-hidden />
            {create.pending ? "Creando…" : "Crear mi hogar"}
          </Button>
        </form>
      </TabsContent>

      <TabsContent value="join">
        <form {...join.form} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="join-code">Código de invitación</Label>
            <Input
              id="join-code"
              name="code"
              required
              maxLength={12}
              autoComplete="off"
              autoCapitalize="characters"
              className="font-mono tracking-widest uppercase"
              placeholder="Ej. 3F9A2B10"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="join-display">
              Tu nombre{" "}
              <span className="text-muted-foreground">(opcional)</span>
            </Label>
            <Input
              id="join-display"
              name="displayName"
              maxLength={80}
              autoComplete="off"
              defaultValue={yourName ?? undefined}
              placeholder="Cómo te verán los demás"
            />
          </div>
          {join.error ? (
            <p role="alert" className="text-sm text-destructive">
              {join.error}
            </p>
          ) : null}
          <Button type="submit" size="lg" disabled={join.pending}>
            <LogIn aria-hidden />
            {join.pending ? "Uniéndote…" : "Unirme al hogar"}
          </Button>
        </form>
      </TabsContent>
    </Tabs>
  );
}
