import { cn } from "@/lib/utils";

/** El titular de una sección de la portada. */
export function SectionTitle({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <h2
      className={cn(
        "font-heading text-[clamp(2rem,4.6vw,3.25rem)] leading-[1.06] font-bold tracking-[-0.025em] text-balance",
        className,
      )}
    >
      {children}
    </h2>
  );
}
