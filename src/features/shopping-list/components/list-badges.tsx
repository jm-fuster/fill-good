import { Store, TrendingDown } from "lucide-react";

import { chainLabel } from "@/features/prices/chains";
import type { ChainSavingsTip } from "@/features/prices/chain-savings";

/** Pista discreta de la tienda preferida de un producto (L15). */
export function ChainBadge({ chain }: { chain: string }) {
  return (
    <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-md bg-muted px-1.5 py-0.5 align-middle text-[11px] font-medium text-muted-foreground no-underline nivel:rounded-tag">
      <Store className="size-3" aria-hidden />
      {chainLabel(chain)}
    </span>
  );
}

/** Aviso de ahorro: otra cadena sale más barata (L15, fase 3; acento de precios). */
export function SavingsBadge({ tip }: { tip: ChainSavingsTip }) {
  return (
    <span
      className="ml-1.5 inline-flex items-center gap-0.5 rounded-md bg-chart-3/10 px-1.5 py-0.5 align-middle text-[11px] font-medium text-price no-underline nivel:rounded-tag"
      title={`Más barato en ${chainLabel(tip.cheaperChain)} que en ${chainLabel(tip.currentChain)}`}
    >
      <TrendingDown className="size-3" aria-hidden />
      {chainLabel(tip.cheaperChain)} −{tip.savingsPct}%
    </span>
  );
}
