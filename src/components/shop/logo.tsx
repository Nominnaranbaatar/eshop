import Link from "next/link";
import { STORE_NAME } from "@/lib/config";
import { cn } from "@/lib/utils";

/** Brand sun colour (terracotta); the arch takes the surrounding text colour. */
export const BRAND_SUN = "#c08a5b";

/** Arch (a doorway: "maison" = house) with a low sun, echoing the day-to-night hero. */
export function LogoMark({ className, detailed = false }: { className?: string; detailed?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("size-7", className)}>
      <path d="M12 58V30a20 20 0 0 1 40 0v28z" fill="currentColor" />
      {detailed && (
        <>
          <path d="M20 58V31a12 12 0 0 1 24 0v27" fill="none" strokeWidth="1.6" className="stroke-background" />
          <path d="M20 51h24" strokeWidth="1.6" className="stroke-background" />
        </>
      )}
      <circle cx="32" cy="45" r="6" fill={BRAND_SUN} />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" aria-label={STORE_NAME} className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className="size-7" />
      <span className="mr-[-0.3em] font-heading text-xl font-medium tracking-[0.3em] uppercase">{STORE_NAME}</span>
    </Link>
  );
}
