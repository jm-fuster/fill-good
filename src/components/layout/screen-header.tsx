"use client";

import { JarActions, JarHeader } from "@/components/layout/nivel-jar";
import { PageHeader } from "@/components/layout/page-header";
import { useLook } from "@/components/look-provider";

/**
 * La cabecera de Inventario y de Lista cuando no hay nada que medir: cargando, vacías
 * o sin poder leerlas. Con contenido, en Nivel, la pinta cada pantalla, que es quien
 * sabe cuánto hay.
 */
export function ScreenHeader({
  title,
  jarTitle = title,
  action,
  loading,
}: {
  title: string;
  /** Más corto si hace falta: en la jarra va mucho más grande. */
  jarTitle?: string;
  action?: React.ReactNode;
  /** La jarra entera, para que la página no se mueva cuando llegue la llena. */
  loading?: boolean;
}) {
  if (useLook() !== "nivel") return <PageHeader title={title} action={action} />;
  return (
    <div className="mb-6">
      <JarHeader title={jarTitle} level={loading ? 0 : undefined}>
        {action ? <JarActions>{action}</JarActions> : null}
      </JarHeader>
    </div>
  );
}
