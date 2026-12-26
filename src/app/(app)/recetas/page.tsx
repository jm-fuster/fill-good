import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/layout/empty-state";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Fab, fabButtonClass } from "@/components/layout/fab";
import { RecipesList } from "@/features/recipes/components/recipes-list";
import { ExploreRecipes } from "@/features/recipes/components/explore-recipes";
import { getSeedRecipeCards } from "@/features/recipes/queries";
import { getRecipeBook } from "@/features/recipes/recipe-book";

export const metadata: Metadata = { title: "Mis recetas" };

export default async function RecetasPage() {
  const [book, seedCards] = await Promise.all([
    getRecipeBook(),
    getSeedRecipeCards(),
  ]);
  const empty = book.recipes.length === 0;

  return (
    <PageContainer>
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

      <div className="flex flex-col gap-6">
        {empty ? (
          <EmptyState
            icon={BookOpen}
            title="Aún no tienes recetas"
            description="Explora el pack de recetas de abajo para empezar, escribe las tuyas, trae las de otras webs con su enlace o guarda las que genere la IA."
            action={
              <Button asChild>
                <Link href="/recetas/nueva">
                  <Plus aria-hidden /> Añade tu primera receta
                </Link>
              </Button>
            }
          />
        ) : (
          <RecipesList {...book} />
        )}

        <ExploreRecipes cards={seedCards} defaultOpen={empty} />
      </div>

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
