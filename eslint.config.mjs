import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import jsxA11y from "eslint-plugin-jsx-a11y";

/**
 * Dos piezas hermanas de JSX fijo (no de un `.map`) con `key` para remontarlas:
 * cada clave tiene que llevar su prefijo (`semana-${n}`). Dos contadores que
 * empiezan en 0 son la MISMA clave, y con claves repetidas React no borra la
 * pieza vieja: la semana del menú se fue apilando en pantalla con cada plato que
 * se abría, tres meses en producción. En producción React no avisa, y ni los
 * tipos ni el build lo ven.
 */
const siblingKeys = {
  create(context) {
    /** Las piezas que cuelgan de un hijo: él mismo, o las ramas de `a ? b : c`. */
    const elementsIn = (node) => {
      if (!node) return [];
      if (node.type === "JSXElement") return [node];
      if (node.type === "JSXExpressionContainer") return elementsIn(node.expression);
      if (node.type === "LogicalExpression") return elementsIn(node.right);
      if (node.type === "ConditionalExpression") {
        return [...elementsIn(node.consequent), ...elementsIn(node.alternate)];
      }
      return [];
    };
    const keyOf = (element) =>
      element.openingElement.attributes.find(
        (a) => a.type === "JSXAttribute" && a.name.name === "key",
      );
    const hasPrefix = ({ value }) =>
      value.type === "Literal" ||
      value.expression.type === "Literal" ||
      (value.expression.type === "TemplateLiteral" &&
        value.expression.quasis[0].value.raw !== "");
    const check = (node) => {
      const keys = node.children.flatMap(elementsIn).map(keyOf).filter(Boolean);
      if (keys.length < 2) return;
      for (const key of keys) {
        if (hasPrefix(key)) continue;
        context.report({
          node: key,
          message:
            "Dos hermanas con `key`: ponle prefijo a cada una (key={`semana-${n}`}). Si coinciden, React deja la vieja en pantalla.",
        });
      }
    };
    return { JSXElement: check, JSXFragment: check };
  },
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Capa 1 de vigilancia de accesibilidad: eslint-config-next solo activa un
  // subconjunto de jsx-a11y. Aquí subimos al preset `strict` (31 reglas en
  // `error`) para que las regresiones WCAG rompan el lint en cada cambio.
  // Solo aplicamos las reglas: el plugin `jsx-a11y` ya lo registra nextVitals,
  // así que redeclararlo daría un error de "plugin ya definido".
  {
    name: "fillgood/a11y-strict",
    rules: jsxA11y.flatConfigs.strict.rules,
  },
  {
    name: "fillgood/claves-de-hermanas",
    plugins: { fillgood: { rules: { "sibling-keys": siblingKeys } } },
    rules: { "fillgood/sibling-keys": "error" },
  },
  // Iconos de Lucide: un solo nombre por icono, el canónico (el del archivo del
  // icono, p. ej. `trash` → `Trash`). Lucide exporta además alias antiguos
  // (Trash2, Loader2, Home…) y el sufijo `…Icon` que genera shadcn: llegó a
  // haber hasta tres nombres para el mismo dibujo (AlertTriangle, TriangleAlert
  // y TriangleAlertIcon). Los alias se retiran entre versiones mayores de
  // Lucide, y en el design system de Figma cada icono es UN componente con el
  // nombre del archivo. Un `shadcn add` vuelve a traer el sufijo: esto lo para.
  {
    name: "fillgood/lucide-nombres-canonicos",
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "lucide-react",
              importNames: ["Trash2", "Loader2", "History", "LineChart", "BarChart3", "Home", "MoreHorizontal", "AlertTriangle"],
              message:
                "Alias antiguo de Lucide: usa el nombre canónico (Trash, LoaderCircle, RotateCcwClock, ChartLine, ChartColumn, House, Ellipsis, TriangleAlert).",
            },
          ],
          patterns: [
            {
              group: ["lucide-react"],
              importNamePattern: "^(?!Lucide).+Icon$",
              message:
                "Sin sufijo «Icon»: importa el icono con su nombre canónico (Check, no CheckIcon). Es lo que añade shadcn al generar componentes.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Service worker generado por Serwist (artefacto de build)
    "public/sw*",
    // Código que ejecuta el plugin de Figma como CUERPO de función (await y
    // return de primer nivel, `figma` y `ARGS` como parámetros): no es un módulo
    // y el parser lo rechazaría. Los scripts de Node de design/figma sí se lintan.
    "design/figma/plugin/**",
    // Los worktrees de otras ramas viven DENTRO del proyecto y ESLint no mira
    // el .gitignore de git: sin esto, el lint de la carpeta principal recorría
    // también el código y el `.next` de la otra rama (unos 20.000 avisos).
    // Solo los worktrees, no todo `.claude/`: ahí está el hook del push, que
    // es código del repo y se linta.
    ".claude/worktrees/**",
  ]),
]);

export default eslintConfig;
