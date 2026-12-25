/** Hasta dónde están llenas las cuatro letras redondas: el nombre se va llenando. */
const ROUND_LETTERS = [
  { cx: 292, level: 0.3 },
  { cx: 404, level: 0.53 },
  { cx: 516, level: 0.77 },
  { cx: 628, level: 1 },
];
/** Lo que queda dentro del trazo: radio 40 menos la mitad de los 20 de grosor. */
const INNER = 31;

/** «Fill Good» escrito con vasos. Toma el color del texto, y el líquido es el suyo. */
export function NivelLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="-2 44 684 216"
      role="img"
      aria-label="Fill Good"
      fill="none"
      stroke="currentColor"
      strokeWidth={20}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M34 190V96a32 32 0 0 1 32-32h5M10 112H64M106 190V113M148 190V60M190 190V60" />
      <path
        d="M106 49c6 8.5 13 15 13 23a13 13 0 0 1-26 0c0-8 7-14.5 13-23z"
        className="fill-liquid stroke-none"
      />
      {ROUND_LETTERS.map(({ cx, level }) => (
        <g key={cx}>
          <path d={segment(cx, 150, INNER, level)} className="fill-liquid stroke-none" />
          <circle cx={cx} cy={150} r={40} />
        </g>
      ))}
      <path d="M332 112V206a40 40 0 0 1-40 40h-26M668 60V190" />
    </svg>
  );
}

/** La «g» sola, para cuando no cabe el nombre: el icono de la app. */
export function NivelMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      role="img"
      aria-label="Fill Good"
      fill="none"
      strokeWidth={10.5}
      strokeLinecap="round"
      className={className}
    >
      <rect width={100} height={100} rx={23} className="fill-jar" />
      <path d={segment(50, 44, 19.5, 0.58)} className="fill-liquid" />
      <g className="stroke-on-jar">
        <circle cx={50} cy={44} r={24.5} />
        <path d="M74.5 20.5V66a19 19 0 0 1-19 19H37" />
      </g>
    </svg>
  );
}

/** El trozo de círculo que ocupa un líquido que llega a `level` (de 0 a 1). */
function segment(cx: number, cy: number, r: number, level: number) {
  if (level >= 1) return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  const y = r - 2 * r * level;
  const half = Math.sqrt(r * r - y * y);
  const at = (n: number) => +n.toFixed(2);
  return `M${at(cx - half)} ${at(cy + y)}A${r} ${r} 0 ${level > 0.5 ? 1 : 0} 0 ${at(cx + half)} ${at(cy + y)}Z`;
}
