"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";

type Option = { value: string; label: string; href: string };

/** Native select (accessible, mobile-friendly). Hrefs are computed on the server. */
export function SortSelect({ value, options }: { value: string; options: Option[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">{mn.catalog.sort}</span>
      <select
        value={value}
        onChange={(e) => {
          const opt = options.find((o) => o.value === e.target.value);
          if (opt) startTransition(() => router.push(opt.href, { scroll: false }));
        }}
        className={cn(
          "h-9 rounded-full border border-input bg-card px-3 pr-8 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
          pending && "opacity-60",
        )}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
