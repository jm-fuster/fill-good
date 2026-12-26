/** Lo que cabe en una cucharada y en una cucharadita. */
export const TABLESPOON_ML = 15;
export const TEASPOON_ML = 5;

/**
 * Los mililitros que en la cocina se miden con cuchara. Se guardan en ml para poder
 * descontarlos y ponerles precio, pero delante de la sartén «30 ml» obliga a hacer la
 * cuenta. Solo lo que sale justo: «20 ml» se queda como está.
 */
const SPOONS = new Map([
  [1.25, "¼ cucharadita"],
  [2.5, "½ cucharadita"],
  [5, "1 cucharadita"],
  [7.5, "½ cucharada"],
  [10, "2 cucharaditas"],
  [15, "1 cucharada"],
  [22.5, "1½ cucharadas"],
  [30, "2 cucharadas"],
  [45, "3 cucharadas"],
  [60, "4 cucharadas"],
]);

export const spoonsLabel = (ml: number) => SPOONS.get(ml);
