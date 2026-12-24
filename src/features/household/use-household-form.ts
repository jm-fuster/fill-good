"use client";

import { useActionState, type SyntheticEvent } from "react";

import { safeAction } from "@/lib/action-error";

import type { ActionState } from "./actions";

/**
 * Los formularios de crear un hogar y de unirse a uno. Que algo falle —un código
 * mal copiado, quedarse sin cobertura al pulsar— se cuenta junto al botón y no
 * borra lo escrito, y eso no sale solo:
 *
 *  - sin `safeAction`, un fallo de red sustituye la pantalla entera por la de
 *    error y, en una primera visita, por la del navegador;
 *  - React vacía el formulario al terminar la acción, también si terminó mal.
 */
export function useHouseholdForm(
  action: (prev: ActionState, data: FormData) => Promise<ActionState>,
  /** La frase del fallo inesperado; `safeAction` le añade el porqué. */
  what: string,
) {
  const [{ error }, formAction, pending] = useActionState(
    (prev: ActionState, data: FormData) => safeAction(action(prev, data), what),
    {},
  );

  return {
    error,
    pending,
    form: {
      action: formAction,
      onReset: (e: SyntheticEvent) => e.preventDefault(),
    },
  };
}
