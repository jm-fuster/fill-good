/** Logo y nombre, para las pantallas por las que se entra a la app. */
export function BrandLockup() {
  return (
    <div className="flex items-center justify-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- marca estática SVG local */}
      <img
        src="/brand/fillgood-logo.svg"
        alt=""
        width={36}
        height={36}
        className="size-9 shrink-0 rounded-md"
        aria-hidden
      />
      <span className="font-heading text-xl font-semibold tracking-tight">
        Fill Good
      </span>
    </div>
  );
}
