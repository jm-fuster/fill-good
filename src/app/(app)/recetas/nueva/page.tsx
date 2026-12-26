import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { RecipeForm } from "@/features/recipes/components/recipe-form";
import { getStockByProduct } from "@/features/inventory/queries";
import { getProductCatalog } from "@/features/shopping-list/queries";
import { getActiveHouseholdId } from "@/features/household/queries";

export const metadata: Metadata = { title: "Nueva receta" };

export default async function NuevaRecetaPage() {
  const [householdId, catalog, stock] = await Promise.all([
    getActiveHouseholdId(),
    getProductCatalog(),
    getStockByProduct(),
  ]);
  return (
    <PageContainer>
      <PageHeader
        title="Nueva receta"
        backHref="/recetas"
        backLabel="Mis recetas"
      />
      <RecipeForm householdId={householdId} catalog={catalog} stock={stock} />
    </PageContainer>
  );
}
