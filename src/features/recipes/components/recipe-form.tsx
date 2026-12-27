"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink, Plus, Trash } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ResponsiveModal,
  ResponsiveModalClose,
  ResponsiveModalContent,
  ResponsiveModalDescription,
  ResponsiveModalFooter,
  ResponsiveModalHeader,
  ResponsiveModalTitle,
} from "@/components/ui/responsive-modal";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { UnsavedNotice } from "@/components/unsaved-notice";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  APPROX,
  convertQuantity,
  formatQuantity,
  roundQuantity,
  UNIT_OPTIONS,
  unitFamily,
} from "@/lib/units";
import { actionErrorMessage, safeAction } from "@/lib/action-error";
import { aiProvenanceAttrs } from "@/lib/ai/provenance";
import { normalizeName } from "@/lib/normalize";
import { cn } from "@/lib/utils";
import { useLeave } from "@/hooks/use-leave";
import { usePastedLines, type Paste } from "@/hooks/use-pasted-lines";
import {
  useLeftUnsaved,
  useUnsaved,
  type LeftUnsaved,
} from "@/hooks/use-unsaved";
import { AiConsentModal } from "@/features/ai-consent/components/ai-consent-modal";
import { useAskConsent } from "@/features/ai-consent/use-ask-consent";
import type { ProductStock } from "@/features/inventory/queries";
import { DOUBTFUL_LABEL } from "@/features/inventory/status";
// El botón de IA vive en `menus` porque nació allí, y se reutiliza tal cual: es
// la firma de IA de la app (el relleno `--ai-fill` que late), y recrear ese
// degradado aquí sería un segundo sitio donde mantener el mismo color.
import { AiGenerateButton } from "@/features/menus/components/ai-generate-button";
import type { CatalogProduct } from "@/features/shopping-list/queries";
import { ProductAutocomplete } from "@/features/shopping-list/components/product-autocomplete";
import type { RecipeForEdit, MealTypeValue, SeasonValue } from "../queries";
import { cleanStepText } from "../ai-draft";
import {
  MAX_INGREDIENT_QUANTITY,
  MAX_RECIPE_DESCRIPTION,
  MAX_RECIPE_MINUTES,
  MAX_RECIPE_STEP_LENGTH,
  MAX_RECIPE_STEPS,
} from "../limits";
import {
  fillRecipe,
  NO_UNIT,
  pasteRecipe,
  toRow,
  type IngredientRow,
  type PastedDraft,
  type PasteTarget,
  type StepRow,
} from "../paste-recipe";
import { readRecipeParts, splitLongStep } from "../read-recipe-text";
import { recipeLinkIn, splitLinks } from "../recipe-link";
import type { RecipeIngredientInput, RecipeInput } from "../schemas";
import { recipeSheetHref } from "../sheet-href";
import {
  contentOf,
  emptyRow,
  emptyStep,
  isUnsaved,
  readWriting,
  unsavedRecipeKey,
  writingOf,
  type RecipeWriting,
} from "../unsaved-recipe";
import { useRecipeLink, type RecipeLink } from "../use-recipe-link";
import {
  MEAL_TYPE_OPTIONS,
  RECIPE_GENERATION_STEPS,
  SEASON_OPTIONS,
} from "../constants";
import {
  createRecipeAction,
  deleteRecipeAction,
  generateRecipeDetailsAction,
  updateRecipeAction,
  type RecipeDetailsDraft,
} from "../actions";
import { LinkNotice } from "./link-notice";

/** Tono del badge de stock por ingrediente (tokens semánticos). */
type StockTone = "muted" | "success" | "warning";

/**
 * Veredicto de stock para un ingrediente ya resuelto a un producto del catálogo.
 * Devuelve `null` cuando el ingrediente no está vinculado (texto libre sin
 * match): en ese caso no se muestra badge, igual que antes de F3.
 */
function stockInfo(
  stock: ProductStock | undefined,
  quantity: string,
  unit: IngredientRow["unit"],
): { text: string; tone: StockTone } | null {
  if (!stock) return { text: "No lo tienes", tone: "muted" };
  if (stock.doubtful) return { text: DOUBTFUL_LABEL, tone: "muted" };

  const have = formatQuantity(stock.quantity, stock.unit);
  const qty = quantity.trim() ? Number(quantity.replace(",", ".")) : null;

  // Sin cantidad pedida en la receta → solo presencia.
  if (qty === null || !Number.isFinite(qty) || qty <= 0) {
    return { text: "En casa", tone: "success" };
  }
  // Sin unidad en la receta no hay nada que comparar.
  if (unit === NO_UNIT) return { text: `Tienes ${have}`, tone: "muted" };

  // El stock se lleva a la unidad de la receta: exacto en la misma familia y,
  // entre ud y medida, con el contenido del envase si el producto lo declara.
  const askUnit = unit;
  const stockInAskUnit = convertQuantity(
    stock.quantity,
    stock.unit,
    askUnit,
    stock.content,
  );
  // Sigue sin poder convertirse (ud contra peso sin contenido) → stock sin veredicto.
  if (stockInAskUnit === null) return { text: `Tienes ${have}`, tone: "muted" };

  // Al cruzar familias el equivalente se muestra entre paréntesis: "3 ud" no
  // deja ver si llega para los 300 ml que pide la receta.
  const crossFamily = unitFamily(askUnit) !== unitFamily(stock.unit);
  const equivalent = formatQuantity(roundQuantity(stockInAskUnit), askUnit);
  // Si el puente ha sido un PESO MEDIO, el equivalente es aproximado y no da
  // para un veredicto: se muestra como pista (gris, con «≈») y decide quien
  // cocina. Un "no te llega" en ámbar sobre un peso estimado sería mentir.
  const approx = crossFamily && stock.content?.estimate === true;
  if (approx) {
    return { text: `Tienes ${have} (${APPROX} ${equivalent})`, tone: "muted" };
  }
  const text = crossFamily ? `Tienes ${have} (${equivalent})` : `Tienes ${have}`;
  return { text, tone: stockInAskUnit >= qty ? "success" : "warning" };
}

type RecipeFormProps = {
  recipe?: RecipeForEdit;
  catalog: CatalogProduct[];
  stock: Record<string, ProductStock>;
  /** De donde se vino: ahí se vuelve al cancelar y al guardar los cambios. */
  backHref?: string;
};

export function RecipeForm({
  householdId,
  ...props
}: RecipeFormProps & { householdId: string | null }) {
  const { recipe, catalog } = props;
  const unsavedKey = unsavedRecipeKey(recipe?.id, householdId);
  const left = useLeftUnsaved(unsavedKey, (value) => readWriting(value, catalog));
  return (
    <RecipeFields
      key={left ? "left" : "saved"}
      {...props}
      unsavedKey={unsavedKey}
      left={left}
    />
  );
}

function RecipeFields({
  recipe,
  catalog,
  stock,
  backHref = "/recetas",
  unsavedKey,
  left,
}: RecipeFormProps & {
  unsavedKey: string;
  /** Lo que se dejó sin guardar la otra vez: se sigue por ahí. */
  left: LeftUnsaved<RecipeWriting> | null;
}) {
  const { leave, leaving } = useLeave();
  const isEdit = Boolean(recipe);

  const saved = useMemo(() => writingOf(recipe), [recipe]);
  const savedContent = useMemo(() => contentOf(saved), [saved]);
  const start = left?.value ?? saved;

  const [name, setName] = useState(start.name);
  const [description, setDescription] = useState(start.description);
  const [servings, setServings] = useState(start.servings);
  const [prepMinutes, setPrepMinutes] = useState(start.minutes);
  const [mealTypes, setMealTypes] = useState<MealTypeValue[]>(start.mealTypes);
  const [season, setSeason] = useState<SeasonValue>(start.season);
  const [rows, setRows] = useState<IngredientRow[]>(start.rows);
  const nextKey = useRef(start.rows.length);
  const [steps, setSteps] = useState<StepRow[]>(start.steps);
  const nextStepKey = useRef(start.steps.length);
  // La marca de IA acompaña al texto guardado, no al campo: en cuanto se toca
  // un paso ya es el borrador de una persona (y guardarlo la quita en la base).
  const stepsFromAi =
    !!recipe?.stepsFromAi &&
    steps.length === recipe.steps.length &&
    steps.every((s, i) => s.text === recipe.steps[i]);

  // Índice del catálogo por nombre normalizado, para resolver el vínculo en vivo
  // mientras se escribe (además del id explícito elegido en el autocompletado).
  const catalogByNorm = useMemo(() => {
    const map = new Map<string, CatalogProduct>();
    for (const p of catalog) map.set(p.normalizedName, p);
    return map;
  }, [catalog]);

  /** Producto vinculado a una fila: id explícito o match exacto por nombre. */
  function resolveProductId(row: IngredientRow): string | null {
    if (row.productId) return row.productId;
    const norm = normalizeName(row.name);
    return norm ? (catalogByNorm.get(norm)?.id ?? null) : null;
  }

  /** Se han pegado unas cantidades que no dicen para cuántos son. */
  const [asksServings, setAsksServings] = useState(start.asksServings);
  const formRef = useRef<HTMLFormElement>(null);
  const servingsRef = useRef<HTMLInputElement>(null);
  const rowsRef = useRef<HTMLUListElement>(null);
  /** El aviso con su «Deshacer», que solo vale para lo último pegado y dentro de aquí. */
  const pasteToast = useRef<string | number | null>(null);
  function dismissPasteToast() {
    if (pasteToast.current !== null) toast.dismiss(pasteToast.current);
  }
  const onLeave = useEffectEvent(dismissPasteToast);
  useEffect(() => () => onLeave(), []);

  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const consent = useAskConsent();

  /*
    El botón de la IA vive dentro del `<fieldset disabled>` que se bloquea al
    generar, así que en cuanto empieza deja de poder recibir el foco y quien va
    con teclado se lo encuentra en `<body>`. Al terminar se le devuelve, que es
    además donde tiene sentido dejarlo: es el botón que se acaba de pulsar y
    está justo encima de lo que ha cambiado.
  */
  const aiButtonRef = useRef<HTMLButtonElement>(null);
  const wasGenerating = useRef(false);
  useEffect(() => {
    if (wasGenerating.current && !generating) aiButtonRef.current?.focus();
    wasGenerating.current = generating;
  }, [generating]);

  function toggleMealType(value: MealTypeValue) {
    setMealTypes((prev) =>
      prev.includes(value)
        ? prev.filter((m) => m !== value)
        : [...prev, value],
    );
  }

  function patchRow(key: number, patch: Partial<IngredientRow>) {
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, ...patch } : r)),
    );
  }

  function addRow() {
    setRows((prev) => [...prev, emptyRow(nextKey.current++)]);
  }

  function removeRow(key: number) {
    setRows((prev) => prev.filter((r) => r.key !== key));
  }

  function patchStep(key: number, text: string) {
    setSteps((prev) =>
      prev.map((s) => (s.key === key ? { ...s, text } : s)),
    );
  }

  function addStep() {
    setSteps((prev) => [...prev, emptyStep(nextStepKey.current++)]);
  }

  function removeStep(key: number) {
    setSteps((prev) => prev.filter((s) => s.key !== key));
  }

  /** Intercambia un paso con el de al lado (dir = -1 sube, +1 baja). */
  function moveStep(index: number, dir: -1 | 1) {
    setSteps((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  const draft: RecipeWriting = {
    name,
    description,
    servings,
    minutes: prepMinutes,
    asksServings,
    mealTypes,
    season,
    rows,
    steps,
  };

  function fill(next: RecipeWriting) {
    setName(next.name);
    setDescription(next.description);
    setServings(next.servings);
    setPrepMinutes(next.minutes);
    setAsksServings(next.asksServings);
    setMealTypes(next.mealTypes);
    setSeason(next.season);
    setRows(next.rows);
    setSteps(next.steps);
    // Las filas que se añadan después no pueden repetir la `key` de una de estas.
    nextKey.current = Math.max(nextKey.current, ...next.rows.map((r) => r.key + 1));
    nextStepKey.current = Math.max(
      nextStepKey.current,
      ...next.steps.map((s) => s.key + 1),
    );
  }

  const [base, setBase] = useState(left?.base ?? savedContent);
  /** Otra persona la ha guardado desde que se dejó a medias. */
  const [isOutdated] = useState(isEdit && base !== savedContent);
  const hasUnsaved = isUnsaved(draft, savedContent);
  const unsaved = useUnsaved(
    unsavedKey,
    hasUnsaved ? draft : null,
    base,
    isEdit
      ? {
          title: "Cambios sin guardar",
          description: "Los encontrarás al volver a editar la receta.",
        }
      : {
          title: "Receta sin guardar",
          description: "Lo que has escrito sigue en «Nueva receta».",
        },
  );
  const [cancelOpen, setCancelOpen] = useState(false);

  /** Vuelve a lo guardado, o a una receta en blanco. */
  function discard() {
    dismissPasteToast();
    recipeLink.forget();
    fill(saved);
    setBase(savedContent);
    return () => fill(draft);
  }

  /** Una sola cuenta para las dos listas: basta con que no se repitan. */
  function nextId(): number {
    const id = Math.max(nextKey.current, nextStepKey.current);
    nextKey.current = nextStepKey.current = id + 1;
    return id;
  }

  /** Rellena el formulario y dice con qué, con la vuelta atrás a mano. */
  function fillWith(pasted: PastedDraft) {
    // Fuera del campo: su desplegable y el teclado tapaban lo que ha entrado.
    if (rowsRef.current?.contains(document.activeElement)) {
      rowsRef.current.focus({ preventScroll: true });
    }
    fill({ ...draft, ...pasted });
    if (!pasted.message) return;
    dismissPasteToast();
    pasteToast.current = toast.success(pasted.message.title, {
      description: pasted.message.notes.join(" ") || undefined,
      duration: 8000,
      action: { label: "Deshacer", onClick: () => fill(draft) },
    });
  }

  const { link, isReading, ...recipeLink } = useRecipeLink(({ recipe: page, url }) => {
    const read = { ...readRecipeParts(page, catalog), minutes: page.minutes, url };
    const filled = fillRecipe(draft, { field: "name", rest: name }, read, nextId);
    if (filled) fillWith(filled);
    return filled !== null;
  });

  /** El enlace de una receta: se lee su página y se rellena lo que falte. */
  function pasteLink(text: string, place: RecipeLink["place"]): boolean {
    const url = recipeLinkIn(text);
    // Con todo escrito, un enlace es texto como otro cualquiera.
    const isFull =
      rows.some((row) => row.name.trim()) && steps.some((step) => step.text.trim());
    if (!url || isFull || generating) return false;
    dismissPasteToast();
    recipeLink.read(url, place);
    return true;
  }

  /**
   * Una receta copiada de una web o de un mensaje: sus ingredientes y sus pasos se
   * reparten por el formulario (`paste-recipe.ts`), caiga donde caiga.
   */
  function pasteWhole(
    target: Omit<PasteTarget, "rest">,
    { data, rest }: Paste,
  ): boolean {
    const pasted = pasteRecipe(draft, { ...target, rest }, data, catalog, nextId);
    if (!pasted) return false;
    recipeLink.forget();
    fillWith(pasted);
    if (target.field === "ingredient" && !pasted.message) {
      document.getElementById(`ing-${target.key}-qty`)?.focus();
    }
    return true;
  }

  /**
   * Pegar un texto con saltos de línea en un paso reparte una línea por paso, y no hace
   * falta partirlo a mano.
   *
   * El paso donde pegas conserva su `key`, que es lo que mantiene el foco donde
   * estaba. La numeración de las líneas la quita `cleanStepText`, el MISMO recorte
   * que se aplica a lo que escribe la IA: dos copias de esa regla acababan
   * arregladas solo en una.
   *
   * @param text El paso con lo pegado en el sitio de la SELECCIÓN: la primera línea va
   *   cosida a lo que hubiera delante del cursor y la última, a lo de detrás.
   */
  function pasteSteps(key: number, text: string): boolean {
    const partes = text
      .split(/\r?\n/)
      .map(cleanStepText)
      .flatMap(splitLongStep)
      .filter(Boolean);
    if (partes.length === 0) return false;

    // El tope se aplica AL PEGAR y no al guardar: ahí ya eran un «Demasiados pasos» y
    // diez filas que borrar a mano.
    const sitio = Math.max(MAX_RECIPE_STEPS - (steps.length - 1), 1);
    const cabe = partes.slice(0, sitio);
    if (cabe.length < partes.length) {
      toast.info(
        `Se han pegado ${cabe.length} pasos: no caben más de ${MAX_RECIPE_STEPS}.`,
      );
    }

    // Las keys se reservan fuera del updater: dentro, un `key++` se ejecutaría
    // dos veces con StrictMode.
    const nuevas = cabe.slice(1).map((text) => ({
      key: nextStepKey.current++,
      text,
    }));
    setSteps((prev) =>
      prev.flatMap((s) =>
        s.key === key ? [{ ...s, text: cabe[0] }, ...nuevas] : [s],
      ),
    );
    return true;
  }

  usePastedLines(
    formRef,
    (text, paste) => {
      const { id } = paste.field;
      if (id === "recipe-name") {
        return pasteLink(paste.data, "name") || pasteWhole({ field: "name" }, paste);
      }
      const row = rows.find(({ key }) => id === `ing-${key}-name`);
      if (row) {
        return (
          pasteLink(paste.data, "ingredients") ||
          pasteWhole({ field: "ingredient", key: row.key }, paste)
        );
      }
      const step = steps.find(({ key }) => id === `recipe-step-${key}`);
      if (!step) return false;
      return (
        pasteWhole({ field: "step", key: step.key }, paste) ||
        // Una línea se queda donde se pega, si cabe.
        ((paste.data.includes("\n") || text.length > MAX_RECIPE_STEP_LENGTH) &&
          pasteSteps(step.key, text))
      );
    },
    { oneLine: true },
  );

  const retryLink = () => link && recipeLink.read(link.url, link.place);
  /** La página de la que salió, si la descripción la dice: dentro del campo no se puede abrir. */
  const source = splitLinks(description).find(({ href }) => href);
  const hasPasteHint = !isEdit && link?.place !== "name";

  /** Raciones para las que están escritas las cantidades, en palabras. */
  const servingsCount = Number(servings) || 2;
  const servingsLabel =
    servingsCount === 1 ? "1 ración" : `${servingsCount} raciones`;

  /** ¿Hay algo escrito? Decide si el botón de IA escribe o REHACE los pasos. */
  const hasSteps = steps.some((s) => s.text.trim().length > 0);

  /**
   * Los ingredientes del formulario tal como los espera el servidor. Lo comparten
   * el guardado y la generación con IA a propósito: la mezcla del borrador
   * (`ai-draft.ts`) empareja por NOMBRE para no romper el vínculo con el catálogo,
   * así que el nombre que viaja al modelo tiene que ser exactamente el que se
   * guardaría. Con dos mapeos, cualquier recorte que se añadiera en uno haría que
   * el modelo viera un ingrediente y la base otro.
   */
  function ingredientInputs(): RecipeIngredientInput[] {
    return rows
      .filter((r) => r.name.trim())
      .map((r) => ({
        name: r.name.trim(),
        quantity: r.quantity.trim()
          ? Number(r.quantity.replace(",", "."))
          : null,
        unit: r.unit === NO_UNIT ? null : r.unit,
        optional: r.optional,
        productId: r.productId,
      }));
  }

  function buildInput(): RecipeInput {
    return {
      name: name.trim(),
      description: description.trim() || null,
      servings: servingsCount,
      prepMinutes: prepMinutes.trim() ? Number(prepMinutes) : null,
      mealTypes,
      seasons: [season],
      // Cada paso viaja en UNA línea: los saltos que se hayan tecleado dentro de
      // un paso se colapsan a un espacio. Si no, un paso con un `\n` dentro
      // volvería del servidor como un paso que se pinta en dos y el editor ya no
      // sabría dónde acaba: pegar un bloque es lo que reparte en varios pasos.
      steps: steps
        .map((s) => s.text.replace(/\s+/g, " ").trim())
        .filter(Boolean),
      ingredients: ingredientInputs(),
    };
  }

  /**
   * Vuelca en el formulario lo que ha escrito la IA. NO guarda nada: lo que se
   * ve es un borrador que se guarda con el botón de siempre, y por eso rehacer
   * los pasos aquí no puede perder nada mientras no se pulse guardar.
   */
  function applyDetails(details: RecipeDetailsDraft) {
    const nextRows = details.ingredients.map(toRow);
    setRows(nextRows.length > 0 ? nextRows : [emptyRow(0)]);
    nextKey.current = Math.max(nextRows.length, 1);

    // Sin pasos en la respuesta, se quedan los que había: el modelo a veces
    // trae solo ingredientes, y aplicar la lista vacía borraba del borrador
    // unos pasos escritos a mano bajo un «Receta escrita».
    if (details.steps.length > 0) {
      setSteps(details.steps.map((text, i) => ({ key: i, text })));
      nextStepKey.current = details.steps.length;
    }

    // Los minutos, solo si no los habías puesto tú: ese dato ya era tuyo.
    if (!prepMinutes.trim() && details.prepMinutes !== null) {
      setPrepMinutes(String(details.prepMinutes));
    }
  }

  /** Lo que no resuelve es la falta de permiso: se llama con `consent.run`. */
  async function generateWithAi(): Promise<{ needsAiConsent?: boolean }> {
    setError(null);
    if (!name.trim()) {
      setError("Escribe primero el nombre del plato.");
      return {};
    }

    setGenerating(true);
    try {
      const result = await generateRecipeDetailsAction({
        name: name.trim(),
        description: description.trim() || null,
        servings: servingsCount,
        mealTypes,
        ingredients: ingredientInputs(),
      });
      if (result.needsAiConsent) return { needsAiConsent: true };
      if (result.error || !result.details) {
        setError(result.error ?? "No se pudo escribir la receta.");
        return {};
      }
      applyDetails(result.details);
      toast.success("Receta escrita. Revísala antes de guardar.");
    } catch (err) {
      setError(actionErrorMessage("No se pudo escribir la receta.", err));
    } finally {
      setGenerating(false);
    }
    return {};
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Escribe el nombre de la receta.");
      return;
    }
    if (mealTypes.length === 0) {
      setError("Marca para qué comida es.");
      return;
    }

    setPending(true);
    const input = buildInput();
    try {
      const result =
        recipe != null
          ? await updateRecipeAction(recipe.id, input)
          : await createRecipeAction(input);
      if (result.error) {
        setError(result.error);
        setPending(false);
        return;
      }
      unsaved.forget();
      toast.success(isEdit ? "Receta actualizada" : "Receta guardada");
      // De una nueva se abre la ficha: lo que sigue es ver qué falta y ponerle día.
      leave(isEdit || !result.id ? backHref : recipeSheetHref(result.id), {
        saved: true,
      });
    } catch (err) {
      setError(actionErrorMessage("No se pudo guardar la receta.", err));
      setPending(false);
    }
  }

  async function handleDelete() {
    if (!recipe) return;
    setDeleting(true);
    const result = await safeAction(
      deleteRecipeAction(recipe.id),
      "No se pudo eliminar la receta.",
    );
    if (result.error) {
      setDeleting(false);
      toast.error(result.error);
      return;
    }
    unsaved.forget();
    toast.success("Receta eliminada");
    leave("/recetas", { saved: true });
  }

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      className="flex flex-col gap-6 pb-8"
    >
      {left ? (
        <UnsavedNotice
          action={isEdit ? "Descartarlos" : "Empezar de cero"}
          discarded={isEdit ? "Cambios descartados" : "Receta en blanco"}
          onDiscard={discard}
        >
          {isEdit
            ? "Aquí tienes los cambios que dejaste sin guardar."
            : "Sigues con la receta que dejaste sin guardar."}
          {isOutdated
            ? " La receta ha cambiado desde entonces: si guardas, se quedará como la ves aquí."
            : null}
        </UnsavedNotice>
      ) : null}

      {/* Datos básicos */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="recipe-name">Nombre</Label>
          <Input
            id="recipe-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={160}
            autoComplete="off"
            placeholder="p. ej. Lentejas con verduras"
            aria-describedby={hasPasteHint ? "recipe-paste-hint" : undefined}
          />
          {hasPasteHint ? (
            <p id="recipe-paste-hint" className="text-xs text-muted-foreground">
              Pega aquí el enlace de una receta, o la receta entera, y cada cosa
              irá a su sitio.
            </p>
          ) : null}
          <LinkNotice
            link={link?.place === "name" ? link : null}
            onRetry={retryLink}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="recipe-description">
            Descripción <span className="text-muted-foreground">(opcional)</span>
          </Label>
          <Textarea
            id="recipe-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={MAX_RECIPE_DESCRIPTION}
            placeholder="Una nota breve sobre el plato"
          />
          {source ? (
            <Button asChild variant="link" className="-my-1 max-w-full self-start px-0">
              <a href={source.href} target="_blank" rel="noreferrer">
                <ExternalLink aria-hidden />
                <span className="truncate">Abrir en {source.text}</span>
              </a>
            </Button>
          ) : null}
        </div>

        {/* `items-end`: si a «Minutos (opcional)» no le llega la media columna,
            pasa a dos líneas y los dos campos siguen a la misma altura. */}
        <div className="grid grid-cols-2 items-end gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="recipe-servings">Raciones</Label>
            <Input
              ref={servingsRef}
              id="recipe-servings"
              type="number"
              inputMode="numeric"
              min={1}
              max={99}
              step={1}
              value={servings}
              onChange={(e) => {
                setServings(e.target.value);
                setAsksServings(false);
              }}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="recipe-minutes" className="flex-wrap gap-y-1">
              Minutos <span className="text-muted-foreground">(opcional)</span>
            </Label>
            <Input
              id="recipe-minutes"
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_RECIPE_MINUTES}
              step={1}
              value={prepMinutes}
              onChange={(e) => setPrepMinutes(e.target.value)}
              placeholder="p. ej. 45"
            />
          </div>
        </div>
      </div>

      {/* Tipo de comida */}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Tipo de comida</legend>
        <p className="mb-1 text-xs text-muted-foreground">
          Puedes marcar varias.
        </p>
        {/* Con `px-3` los tres caben también a 320 px. El `flex-wrap` es para quien
            lleva la letra ampliada. */}
        <div className="flex flex-wrap gap-2">
          {MEAL_TYPE_OPTIONS.map((o) => {
            const active = mealTypes.includes(o.value);
            return (
              <Button
                key={o.value}
                type="button"
                variant={active ? "default" : "outline"}
                size="lg"
                aria-pressed={active}
                onClick={() => toggleMealType(o.value)}
                className="flex-1 px-3"
              >
                {o.label}
              </Button>
            );
          })}
        </div>
      </fieldset>

      {/* Temporada */}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Temporada</legend>
        <div className="flex flex-wrap gap-2">
          {SEASON_OPTIONS.map((o) => {
            const active = season === o.value;
            return (
              <Button
                key={o.value}
                type="button"
                variant={active ? "default" : "outline"}
                aria-pressed={active}
                onClick={() => setSeason(o.value)}
                className="flex-1 px-3"
              >
                {o.label}
              </Button>
            );
          })}
        </div>
      </fieldset>

      {/*
        Los dos bloques que la IA reescribe se bloquean mientras escribe, y es un
        `disabled` de <fieldset> —que el navegador propaga a todo lo de dentro—
        para no repetirlo campo a campo. Sin esto, lo que teclearas durante la
        espera (hasta 45 s) desaparecía sin aviso en cuanto llegaba el borrador:
        `applyDetails` reemplaza las dos listas por la foto que se envió.
      */}
      {/* Ingredientes */}
      <fieldset className="flex flex-col gap-3" disabled={generating}>
        <legend className="mb-1 text-sm font-medium">Ingredientes</legend>
        {asksServings ? (
          <div className="flex flex-col gap-2 rounded-xl border border-warning/40 bg-warning/15 p-3">
            <p className="text-sm text-warning">
              Lo que has pegado no dice para cuántas raciones es. Ahora pone{" "}
              {servingsCount}.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setAsksServings(false);
                // Al centro: arriba lo tapaba el aviso de lo que se acaba de pegar.
                servingsRef.current?.scrollIntoView({ block: "center" });
                servingsRef.current?.focus({ preventScroll: true });
                servingsRef.current?.select();
              }}
              className="self-start bg-background"
            >
              Cambiar raciones
            </Button>
          </div>
        ) : (
          <p className="mb-1 text-xs text-muted-foreground">
            Con las cantidades para {servingsLabel}. Si pegas una lista, cada
            línea es un ingrediente.
          </p>
        )}
        <LinkNotice
          link={link?.place === "ingredients" ? link : null}
          onRetry={retryLink}
        />
        <ul
          ref={rowsRef}
          tabIndex={-1}
          className="flex flex-col gap-3 outline-none"
        >
          {rows.map((row) => {
            const resolved = resolveProductId(row);
            const info = resolved
              ? stockInfo(stock[resolved], row.quantity, row.unit)
              : null;
            return (
            <li
              key={row.key}
              className="flex flex-col gap-2 rounded-lg border p-3"
            >
              {/* Etiquetas visibles y no solo placeholder: al escribir, el
                  placeholder desaparece y con él la única pista de qué era cada
                  campo. En text-xs para no engordar una fila que se repite. */}
              <div className="flex items-end gap-2">
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <Label
                    htmlFor={`ing-${row.key}-name`}
                    className="text-xs text-muted-foreground"
                  >
                    Ingrediente
                  </Label>
                  <ProductAutocomplete
                    id={`ing-${row.key}-name`}
                    products={catalog}
                    value={row.name}
                    onValueChange={(v) =>
                      patchRow(row.key, { name: v, productId: null })
                    }
                    onSelect={(p) =>
                      patchRow(row.key, { name: p.name, productId: p.id })
                    }
                    required={false}
                    inputName="ingredient-name"
                    placeholder="p. ej. Lentejas"
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Quitar ingrediente"
                  onClick={() => removeRow(row.key)}
                >
                  <Trash aria-hidden />
                </Button>
              </div>
              {info ? (
                <Badge
                  className={cn(
                    "self-start border-transparent",
                    info.tone === "success" && "bg-success/15 text-success",
                    info.tone === "warning" && "bg-warning/15 text-warning",
                    info.tone === "muted" && "bg-muted text-muted-foreground",
                  )}
                >
                  {info.text}
                </Badge>
              ) : null}
              {row.source ? (
                <p className="text-xs break-words text-muted-foreground">
                  Ponía: {row.source}
                </p>
              ) : null}
              {/* La unidad crece hasta lo que ocupa «Mililitros (ml)» y la cantidad
                  se queda con el resto. Con la letra ampliada, `flex-wrap` baja
                  «Opcional» en vez de sacarlo de la pantalla. */}
              <div className="flex flex-wrap items-end gap-x-2 gap-y-3">
                <div className="flex max-w-24 grow basis-14 flex-col gap-1.5">
                  <Label
                    htmlFor={`ing-${row.key}-qty`}
                    className="text-xs text-muted-foreground"
                  >
                    Cantidad
                  </Label>
                  <Input
                    id={`ing-${row.key}-qty`}
                    value={row.quantity}
                    onChange={(e) =>
                      patchRow(row.key, { quantity: e.target.value })
                    }
                    type="number"
                    inputMode="decimal"
                    min={0}
                    /* El tope es el de la columna (`numeric(10, 2)`): más largo
                       que eso no es una cantidad, es un cero de más al teclear, y
                       sin `max` el navegador lo enviaba y reventaba el guardado. */
                    max={MAX_INGREDIENT_QUANTITY}
                    step="any"
                    placeholder="p. ej. 2"
                    /* A 320 px la pista no cabe, y cortada («p. ej.») dice menos
                       que nada: el campo ya tiene su etiqueta. */
                    className="pr-1 max-[21.5rem]:placeholder:text-transparent"
                  />
                </div>
                <div className="flex max-w-35 min-w-0 grow-3 basis-32 flex-col gap-1.5">
                  <Label
                    htmlFor={`ing-${row.key}-unit`}
                    className="text-xs text-muted-foreground"
                  >
                    Unidad
                  </Label>
                  <Select
                    value={row.unit}
                    onValueChange={(v) =>
                      patchRow(row.key, { unit: v as IngredientRow["unit"] })
                    }
                  >
                    {/* A 320 px a «Mililitros (ml)» le faltan 7 px: se los da el
                        margen de dentro. Las cucharas pegadas llegan en ml. */}
                    <SelectTrigger
                      id={`ing-${row.key}-unit`}
                      className="w-full max-[21.5rem]:gap-1 max-[21.5rem]:px-2"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_UNIT}>Sin unidad</SelectItem>
                      {UNIT_OPTIONS.map((u) => (
                        <SelectItem key={u.value} value={u.value}>
                          {u.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {/* El rótulo va encima, como en los otros dos. Al lado del
                    interruptor, la fila no cabía en un móvil de 360 y la página se
                    movía de lado. */}
                <Label className="ml-auto flex-col items-end gap-1.5 text-xs text-muted-foreground">
                  Opcional
                  <span className="flex h-11 items-center">
                    <Switch
                      checked={row.optional}
                      onCheckedChange={(v) =>
                        patchRow(row.key, { optional: v })
                      }
                      aria-label="Ingrediente opcional"
                    />
                  </span>
                </Label>
              </div>
            </li>
            );
          })}
        </ul>
        <Button
          type="button"
          variant="outline"
          onClick={addRow}
          className="self-start"
        >
          <Plus aria-hidden /> Añadir ingrediente
        </Button>
      </fieldset>

      {/* Pasos */}
      <fieldset className="flex flex-col gap-3" disabled={generating}>
        <legend className="mb-1 text-sm font-medium">
          Pasos <span className="text-muted-foreground">(opcional)</span>
        </legend>
        <p className="mb-1 text-xs text-muted-foreground">
          Uno por paso, en orden, con las cantidades para {servingsLabel}. Si
          pegas varias líneas, cada una es un paso.
        </p>
        <ol
          className="flex flex-col gap-3"
          {...aiProvenanceAttrs(stepsFromAi)}
        >
          {steps.map((step, index) => (
            <li
              key={step.key}
              className="flex flex-col gap-2 rounded-lg border p-3"
            >
              <div className="flex items-start gap-2">
                {/*
                  El número ES la etiqueta del campo: una etiqueta aparte diría
                  «Paso 3» pegada a un 3, y sin ella el campo se queda sin nombre
                  accesible. Lo que se oye es «Paso 3»; lo que se ve, el 3.
                */}
                <Label
                  htmlFor={`recipe-step-${step.key}`}
                  className="mt-2 flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground"
                >
                  <span className="sr-only">Paso </span>
                  {index + 1}
                </Label>
                <Textarea
                  id={`recipe-step-${step.key}`}
                  value={step.text}
                  onChange={(e) => patchStep(step.key, e.target.value)}
                  maxLength={MAX_RECIPE_STEP_LENGTH}
                  /* `min-w-0`: sin él, el campo mide como poco su palabra más
                     larga, y un enlace pegado en un paso ensanchaba la página. */
                  className="min-h-20 min-w-0"
                  placeholder="p. ej. Sofríe la cebolla a fuego medio 5 minutos"
                />
              </div>
              <div className="flex gap-1">
                {/*
                  En los extremos van `aria-disabled` y NO `disabled`: con
                  `disabled`, subir un paso hasta el primer puesto apagaba el
                  botón que estabas pulsando en el mismo repintado, el foco se
                  caía a <body> y con teclado había que tabular desde el
                  principio del formulario. `moveStep` ya no hace nada en el
                  borde, así que el botón sigue ahí, anunciado como no
                  disponible, y el foco se queda contigo.
                */}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Subir el paso ${index + 1}`}
                  onClick={() => moveStep(index, -1)}
                  aria-disabled={index === 0}
                  className="aria-disabled:opacity-50"
                >
                  <ChevronUp aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Bajar el paso ${index + 1}`}
                  onClick={() => moveStep(index, 1)}
                  aria-disabled={index === steps.length - 1}
                  className="aria-disabled:opacity-50"
                >
                  <ChevronDown aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Quitar el paso ${index + 1}`}
                  onClick={() => removeStep(step.key)}
                  className="ml-auto"
                >
                  <Trash aria-hidden />
                </Button>
              </div>
            </li>
          ))}
        </ol>
        {/*
          Las dos formas de añadir pasos, en la misma fila y por orden de
          esfuerzo: a mano a la izquierda, con IA a la derecha. `flex-wrap` es la
          red de seguridad —si un día crecen las etiquetas o el usuario tiene el
          tipo de letra grande, el de IA baja debajo en vez de desbordar—.

          El de IA va con la firma de la app: `AiGenerateButton`, cuyo relleno
          late con `--ai-fill` (verde de marca → ámbar). Las etiquetas de los dos
          son cortas a propósito, porque comparten ancho: mientras genera, el
          mensaje de progreso SUSTITUYE a la etiqueta, así que una larga
          ensancharía el botón y partiría la fila a mitad de la espera.
        */}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={addStep}>
            <Plus aria-hidden /> Añadir paso
          </Button>
          <AiGenerateButton
            ref={aiButtonRef}
            type="button"
            onClick={() => void consent.run(generateWithAi)}
            loading={generating}
            disabled={pending || isReading}
            steps={RECIPE_GENERATION_STEPS}
            busyLabel="Escribiendo la receta con IA"
          >
            {hasSteps ? "Rehacer con IA" : "Escribir con IA"}
          </AiGenerateButton>
        </div>
        <p className="text-xs text-muted-foreground">
          La IA escribe los pasos y completa las cantidades que falten arriba,
          sin tocar los ingredientes que ya hayas puesto. Revísalo antes de
          guardar.
        </p>
      </fieldset>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        {/*
          Guardar y eliminar se bloquean mientras la IA escribe: guardar a mitad
          dejaba una versión escrita y, un rato después, el borrador pisando el
          formulario con un «revísala antes de guardar» encima — con el usuario
          convencido de que eso ya lo había guardado. Igual mientras se lee un enlace.
        */}
        <Button
          type="submit"
          size="lg"
          loading={pending}
          disabled={generating || isReading}
        >
          {pending
            ? "Guardando…"
            : isEdit
              ? "Guardar cambios"
              : "Guardar receta"}
        </Button>
        {isEdit ? (
          <Button
            type="button"
            variant="destructive"
            onClick={() => setDeleteOpen(true)}
            disabled={pending || generating || isReading}
          >
            <Trash aria-hidden /> Eliminar receta
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          onClick={() => (hasUnsaved ? setCancelOpen(true) : leave(backHref))}
          disabled={pending}
        >
          Cancelar
        </Button>
      </div>

      <ResponsiveModal open={cancelOpen} onOpenChange={setCancelOpen}>
        <ResponsiveModalContent>
          <ResponsiveModalHeader>
            <ResponsiveModalTitle>
              {isEdit ? "¿Descartar los cambios?" : "¿Descartar esta receta?"}
            </ResponsiveModalTitle>
            <ResponsiveModalDescription>
              {isEdit
                ? "La receta se quedará como estaba."
                : "Se borrará lo que has escrito."}
            </ResponsiveModalDescription>
          </ResponsiveModalHeader>
          <ResponsiveModalFooter className="gap-2">
            <Button
              type="button"
              variant="destructive"
              size="lg"
              loading={leaving}
              onClick={() => {
                unsaved.forget();
                leave(backHref);
              }}
            >
              Sí, descartar
            </Button>
            <ResponsiveModalClose asChild>
              <Button type="button" variant="ghost">
                Seguir escribiendo
              </Button>
            </ResponsiveModalClose>
          </ResponsiveModalFooter>
        </ResponsiveModalContent>
      </ResponsiveModal>

      {isEdit ? (
        <ResponsiveModal open={deleteOpen} onOpenChange={setDeleteOpen}>
          <ResponsiveModalContent>
            <ResponsiveModalHeader>
              <ResponsiveModalTitle>¿Eliminar esta receta?</ResponsiveModalTitle>
              <ResponsiveModalDescription>
                Se quitará de tu recetario. Los menús que la usaran dejarán ese
                hueco vacío. Esta acción no se puede deshacer.
              </ResponsiveModalDescription>
            </ResponsiveModalHeader>
            <ResponsiveModalFooter className="gap-2">
              <Button
                type="button"
                variant="destructive"
                size="lg"
                onClick={handleDelete}
                loading={deleting}
              >
                {deleting ? "Eliminando…" : "Sí, eliminar"}
              </Button>
              <ResponsiveModalClose asChild>
                <Button type="button" variant="ghost">
                  Cancelar
                </Button>
              </ResponsiveModalClose>
            </ResponsiveModalFooter>
          </ResponsiveModalContent>
        </ResponsiveModal>
      ) : null}

      {/*
        Puerta de consentimiento bajo demanda: se abre solo si la generación
        vuelve con `needsAiConsent`, y al aceptar reintenta lo que el usuario
        había pedido. Nunca coincide abierta con la de eliminar.
      */}
      <AiConsentModal
        open={consent.asking}
        onOpenChange={(open) => !open && consent.dismiss()}
        onAccepted={consent.accept}
      />
    </form>
  );
}
