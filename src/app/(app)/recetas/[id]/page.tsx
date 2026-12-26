import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { RecipeForm } from "@/features/recipes/components/recipe-form";
import { getRecipeForEdit } from "@/features/recipes/queries";
import { recipeSheetHref } from "@/features/recipes/sheet-href";
import { getStockByProduct } from "@/features/inventory/queries";
import { getProductCatalog } from "@/features/shopping-list/queries";
import { getActiveHouseholdId } from "@/features/household/queries";
import { backTo } from "@/lib/back-to";

export const metadata: Metadata = { title: "Editar receta" };

/**
 * El formulario de una receta. Lo demás que se hace con ella —ponerla en un día,
 * cocinarla, valorarla— está en su ficha (`RecipeSheet`), y a ella se vuelve; si se vino
 * de la de Hoy o «Qué puedes cocinar», `desde` lo dice.
 */
export default async function EditarRecetaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ desde?: string }>;
}) {
  const [{ id }, { desde }] = await Promise.all([params, searchParams]);
  // Todo sale a la vez: nada de lo de abajo necesita la receta, solo su id.
  // Pero el 404 sigue mandando: primero se espera la receta, y si no existe
  // el resto se descarta sin que su posible fallo cambie la respuesta (el
  // `catch` vacío solo evita un rechazo sin manejar).
  const rest = Promise.all([
    getActiveHouseholdId(),
    getProductCatalog(),
    getStockByProduct(),
  ]);
  rest.catch(() => {});
  const recipe = await getRecipeForEdit(id);
  if (!recipe) notFound();
  const [householdId, catalog, stock] = await rest;
  const back = desde
    ? backTo(desde)
    : { href: recipeSheetHref(id), label: "La receta" };

  return (
    <PageContainer>
      <PageHeader
        title="Editar receta"
        backHref={back.href}
        backLabel={back.label}
      />
      <RecipeForm
        householdId={householdId}
        recipe={recipe}
        catalog={catalog}
        stock={stock}
        backHref={back.href}
      />
    </PageContainer>
  );
}
