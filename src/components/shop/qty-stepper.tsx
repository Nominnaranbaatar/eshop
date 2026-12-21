"use client";

import { MinusIcon, PlusIcon } from "lucide-react";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";

type Props = {
  value: number;
  min?: number;
  max: number;
  onChange: (next: number) => void;
  disabled?: boolean;
  className?: string;
  label?: string;
};

export function QtyStepper({ value, min = 1, max, onChange, disabled, className, label = mn.cart.qty }: Props) {
  const btn = "inline-flex size-9 items-center justify-center rounded-full hover:bg-muted disabled:opacity-30";
  return (
    <div role="group" aria-label={label} className={cn("inline-flex items-center rounded-full border bg-card", className)}>
      <button
        type="button"
        className={btn}
        aria-label={mn.cart.decrease}
        disabled={disabled || value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        <MinusIcon className="size-3.5" />
      </button>
      <output className="w-8 text-center text-sm tabular-nums" aria-live="polite">
        {value}
      </output>
      <button
        type="button"
        className={btn}
        aria-label={mn.cart.increase}
        disabled={disabled || value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        <PlusIcon className="size-3.5" />
      </button>
    </div>
  );
}
