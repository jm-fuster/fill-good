import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { ReceiptReview } from "@/features/receipts/components/receipt-review";
import {
  getAliasSightings,
  getAlreadyStockedProductIds,
  getReceipt,
  getReceiptItems,
  getReceiptSuggestions,
  getReviewContents,
} from "@/features/receipts/queries";
import { getHouseholdChains } from "@/features/household/queries";
import { getProductCatalog } from "@/features/shopping-list/queries";

export const metadata: Metadata = { title: "Revisar ticket" };

export default async function RevisarPage({
  params,
}: {
  params: Promise<{ receiptId: string }>;
}) {
  const { receiptId } = await params;
  const receipt = await getReceipt(receiptId);
  // Se descartó, es de otro hogar o aún se está leyendo: a los tickets que sí hay.
  if (!receipt || receipt.status === "processing") redirect("/escanear");

  const [
    items,
    products,
    alreadyStockedProductIds,
    householdChains,
    aliasSightings,
  ] = await Promise.all([
    getReceiptItems(receiptId),
    getProductCatalog(),
    getAlreadyStockedProductIds(receipt),
    getHouseholdChains(),
    getAliasSightings(),
  ]);
  const [suggestions, contentOf] = await Promise.all([
    getReceiptSuggestions(items),
    getReviewContents(items),
  ]);

  return (
    <PageContainer>
      <PageHeader
        title="Revisar ticket"
        description="Esto es lo que hemos leído. Toca un producto si hay algo que corregir."
        backHref="/escanear"
        backLabel="Añadir ticket"
      />
      <ReceiptReview
        receipt={receipt}
        items={items}
        products={products.map((p) => ({
          id: p.id,
          name: p.name,
          normalizedName: p.normalizedName,
          defaultLocation: p.defaultLocation,
          purchaseCount: p.purchaseCount,
        }))}
        packByProduct={Object.fromEntries(
          products
            .filter((p) => p.packSize != null)
            .map((p) => [p.id, p.packSize as number]),
        )}
        contentOf={contentOf}
        suggestions={suggestions}
        alreadyStockedProductIds={alreadyStockedProductIds}
        unitByProduct={Object.fromEntries(
          products.map((p) => [p.id, p.defaultUnit]),
        )}
        householdChains={householdChains.chains}
        aliasSightings={aliasSightings}
      />
    </PageContainer>
  );
}
