"use client";

import { useEffect, useRef } from "react";
import { useSession } from "@clerk/nextjs";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "./types";

/**
 * Por qué puede haberse perdido algún cambio:
 *  · `subscribed` — al suscribirse y en cada reconexión;
 *  · `visible` — al volver la pestaña a primer plano (el móvil corta el socket
 *    al dormirse, y el token de Clerk puede haber caducado mientras dormía);
 *  · `degraded` — sondeo mientras el canal está caído;
 *  · `heartbeat` — latido de seguridad con la pestaña a la vista, que acota
 *    cuánto puede divergir la pantalla si un evento no llega nunca.
 */
export type DesyncReason = "subscribed" | "visible" | "degraded" | "heartbeat";

/** Los tokens de Clerk caducan ~60 s: se renueva el auth de Realtime antes. */
const TOKEN_REFRESH_MS = 50_000;
/** Latido de seguridad con la pestaña visible (ver `DesyncReason`). */
const HEARTBEAT_MS = 30_000;
/** Sondeo mientras el canal está caído. */
const DEGRADED_MS = 8_000;

/** Payload de Realtime, con lo mínimo que necesitamos tipado. */
export type ChangePayload = {
  eventType: "INSERT" | "UPDATE" | "DELETE";
  table: string;
  /** Cuándo se guardó, con la hora de la base. */
  commit_timestamp: string;
  new?: Record<string, unknown>;
  old?: Record<string, unknown>;
};

/**
 * Una suscripción a los cambios de la base que aguanta la vida de un móvil: se
 * duerme, pierde la red y vuelve con la sesión caducada.
 */
export function useRealtimeChannel({
  client,
  topic,
  changes,
  onChange,
  onDesync,
}: {
  /** null mientras supabase-js se descarga (ver `useSupabaseBrowser`). */
  client: SupabaseClient<Database> | null;
  /**
   * Nombre del canal; vacío = ninguno. Dos suscripciones a la vez no pueden
   * llevar el mismo: Supabase las trataría como una.
   */
  topic: string;
  /** Qué filas de qué tablas. Si cambia, tiene que cambiar también el `topic`. */
  changes: { table: string; filter: string }[];
  onChange?: (payload: ChangePayload) => void;
  onDesync?: (reason: DesyncReason) => void;
}) {
  const { session } = useSession();

  // Se leen por referencia para que la suscripción no se rehaga en cada render
  // (llegan como funciones nuevas cada vez). Este efecto va PRIMERO: dentro del
  // mismo commit se ejecuta antes que el de la suscripción.
  const latest = useRef({ changes, onChange, onDesync });
  useEffect(() => {
    latest.current = { changes, onChange, onDesync };
  });

  useEffect(() => {
    if (!topic || !session || !client) return;
    let cancelled = false;
    let starting = false;
    let channel: RealtimeChannel | null = null;
    let degraded: ReturnType<typeof setInterval> | null = null;

    const desync = (reason: DesyncReason) => {
      if (!cancelled) latest.current.onDesync?.(reason);
    };

    // Nunca lanza: sin cobertura Clerk no puede dar un token, y eso aquí es «aún
    // no», no un fallo que haya que recoger en cada llamada.
    const refreshAuth = async () => {
      const token = await session.getToken().catch(() => null);
      if (cancelled || !token) return null;
      client.realtime.setAuth(token);
      return token;
    };

    const stopDegraded = () => {
      if (degraded === null) return;
      clearInterval(degraded);
      degraded = null;
    };

    const startDegraded = () => {
      if (degraded !== null || cancelled) return;
      degraded = setInterval(() => {
        if (document.visibilityState === "visible") desync("degraded");
      }, DEGRADED_MS);
    };

    /*
      Se puede llamar las veces que haga falta. Abrir la app sin cobertura
      dejaba esto a medias: el primer token fallaba, y al volver la red nadie lo
      reintentaba, así que lo que hiciera el otro móvil solo se veía al salir de
      la app y volver.
    */
    const start = async () => {
      if (channel || starting) return;
      starting = true;
      const token = await refreshAuth();
      starting = false;
      if (cancelled || !token) return;
      channel = client.channel(topic);
      for (const { table, filter } of latest.current.changes) {
        channel.on(
          "postgres_changes",
          { event: "*", schema: "public", table, filter },
          (payload) => {
            if (cancelled) return;
            latest.current.onChange?.(payload as unknown as ChangePayload);
          },
        );
      }
      channel.subscribe((status) => {
        if (cancelled) return;
        if (status === "SUBSCRIBED") {
          stopDegraded();
          // Al (re)conectar, lo que pasara mientras el canal no estaba no ha
          // llegado a nadie: una relectura lo recupera.
          desync("subscribed");
          return;
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          startDegraded();
        }
      });
    };

    void start();

    const heartbeat = setInterval(() => {
      if (document.visibilityState === "visible") desync("heartbeat");
      void start();
    }, HEARTBEAT_MS);

    const tokenTimer = setInterval(() => {
      void refreshAuth();
    }, TOKEN_REFRESH_MS);

    const onOnline = () => void start();
    window.addEventListener("online", onOnline);

    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      // El token pudo caducar con la pestaña dormida (los timers no corren
      // fiablemente en segundo plano), así que primero se renueva el auth.
      if (channel) void refreshAuth();
      else void start();
      desync("visible");
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      clearInterval(tokenTimer);
      clearInterval(heartbeat);
      stopDegraded();
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
      if (channel) void client.removeChannel(channel);
    };
  }, [topic, session, client]);
}
