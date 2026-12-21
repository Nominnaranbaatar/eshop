import Link from "next/link";
import { STORE_NAME } from "@/lib/config";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("size-7", className)}>
      <rect width="64" height="64" rx="14" className="fill-primary" />
      <path
        d="M23 27v-4a9 9 0 0 1 18 0v4"
        fill="none"
        strokeWidth="3.5"
        strokeLinecap="round"
        className="stroke-primary-foreground"
      />
      <path d="M16 27h32l-2.5 22a3 3 0 0 1-3 2.6H21.5a3 3 0 0 1-3-2.6z" className="fill-primary-foreground" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className="font-heading text-xl tracking-tight italic">{STORE_NAME}</span>
    </Link>
  );
}
