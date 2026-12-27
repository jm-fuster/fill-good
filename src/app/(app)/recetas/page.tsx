import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { LivePage } from "@/components/live-page";
import { Fab, fabButtonClass } from "@/components/layout/fab";
import { RecipesList } from "@/features/recipes/components/recipes-list";
import { getRecipeBook } from "@/features/recipes/recipe-book";
import { nowMs } from "@/lib/dates";

export const metadata: Metadata = { title: "Mis recetas" };

export default async function RecetasPage() {
  const loadedAt = nowMs();
  const book = await getRecipeBook();

  return (
    <PageContainer>
      <LivePage loadedAt={loadedAt} shows={["pantry", "menu"]} />
      {/*
        El recetario cuelga de Menús (la bottom nav mantiene esa pestaña activa
        aquí, vía `matchPrefixes`), así que la vuelta va explícita como en el
        historial del inventario. Antes esa jerarquía la dibujaba un conmutador
        «Semana | Recetario»; ahora se entra por el icono del header de /menus.
      */}
      <PageHeader
        title="Mis recetas"
        backHref="/menus"
        backLabel="Menús"
        action={
          <Button asChild className="hidden md:inline-flex">
            <Link href="/recetas/nueva">
              <Plus aria-hidden />
              Nueva receta
            </Link>
          </Button>
        }
      />

      <RecipesList book={book} />

      <Fab className="md:hidden">
        <Button
          asChild
          size="icon"
          aria-label="Nueva receta"
          className={fabButtonClass}
        >
          <Link href="/recetas/nueva">
            <Plus className="size-6" aria-hidden />
          </Link>
        </Button>
      </Fab>
    </PageContainer>
  );
}
