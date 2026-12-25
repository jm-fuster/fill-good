import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChefHat } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { RecipeForm } from "@/features/recipes/components/recipe-form";
import { RecipeRating } from "@/features/recipes/components/recipe-rating";
import { CostBadge } from "@/features/recipes/components/cost-badge";
import {
  getRecipeCost,
  getRecipeForEdit,
  getRecipeRating,
} from "@/features/recipes/queries";
import { getStockByProduct } from "@/features/inventory/queries";
import { getProductCatalog } from "@/features/shopping-list/queries";

export const metadata: Metadata = { title: "Editar receta" };

export default async function EditarRecetaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Todo sale a la vez: nada de lo de abajo necesita la receta, solo su id.
  // Pero el 404 sigue mandando: primero se espera la receta, y si no existe
  // el resto se descarta sin que su posible fallo cambie la respuesta (el
  // `catch` vacío solo evita un rechazo sin manejar).
  const rest = Promise.all([
    getRecipeRating(id),
    getRecipeCost(id),
    getProductCatalog(),
    getStockByProduct(),
  ]);
  rest.catch(() => {});
  const recipe = await getRecipeForEdit(id);
  if (!recipe) notFound();
  const [rating, cost, catalog, stock] = await rest;

  return (
    <PageContainer>
      <PageHeader
        title={recipe.name}
        backHref="/recetas"
        backLabel="Mis recetas"
        // Debajo del nombre y no al lado: ahí le quitaba el ancho al título, y en
        // un móvil el coste salía partido en tres líneas.
        description={
          cost.pricedCount > 0 ? (
            <CostBadge cost={cost} className="mt-1.5" />
          ) : undefined
        }
        action={
          /*
            Cocinar es lo único que se hace con una receta además de editarla, y
            esta página es un formulario largo: sin el botón aquí arriba, la única
            puerta al modo cocinado pasaba por el menú, o sea que quien cocina algo
            que no había planificado no tenía ninguna. Solo con pasos escritos, que
            es lo que el modo va guiando.
          */
          recipe.steps.length > 0 ? (
            <Button asChild variant="outline" size="icon" aria-label="Cocinar paso a paso">
              <Link href={`/recetas/${recipe.id}/cocinar`}>
                <ChefHat aria-hidden />
              </Link>
            </Button>
          ) : undefined
        }
      />
      <div className="mb-6">
        <RecipeRating
          recipeId={recipe.id}
          initialUserRating={rating.userRating}
          avg={rating.avg}
          count={rating.count}
        />
      </div>
      <RecipeForm recipe={recipe} catalog={catalog} stock={stock} />
    </PageContainer>
  );
}
