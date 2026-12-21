"use client";

import Image from "next/image";
import { useState } from "react";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";

type Media = { url: string; alt: string };

export function ProductGallery({ name, media }: { name: string; media: Media[] }) {
  const [active, setActive] = useState(0);
  const current = media[active] ?? media[0];
  if (!current) return <div className="aspect-4/5 rounded-3xl bg-muted" />;

  return (
    <div className="flex flex-col-reverse gap-3 md:flex-row">
      {media.length > 1 && (
        <ul className="flex gap-3 overflow-x-auto md:w-20 md:flex-col">
          {media.map((m, i) => (
            <li key={m.url} className="shrink-0">
              <button
                type="button"
                onClick={() => setActive(i)}
                aria-label={mn.product.imageOf(name, i + 1)}
                aria-current={i === active ? "true" : undefined}
                className={cn(
                  "relative block aspect-4/5 w-16 overflow-hidden rounded-xl bg-muted ring-offset-2 ring-offset-background transition md:w-20",
                  i === active ? "ring-2 ring-primary" : "opacity-70 hover:opacity-100",
                )}
              >
                <Image src={m.url} alt="" fill sizes="80px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative aspect-4/5 flex-1 overflow-hidden rounded-3xl bg-muted">
        <Image
          key={current.url}
          src={current.url}
          alt={current.alt || mn.product.imageOf(name, active + 1)}
          fill
          priority
          sizes="(min-width: 1024px) 45vw, 100vw"
          className="object-cover"
        />
      </div>
    </div>
  );
}
