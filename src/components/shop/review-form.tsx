"use client";

import { StarIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import { deleteReviewAction, saveReviewAction } from "@/server/actions/account";

const t = mn.product.review;

export function ReviewForm({ productId, existing }: { productId: number; existing: { rating: number; title: string; body: string } | null }) {
  const [pending, start] = useTransition();
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [title, setTitle] = useState(existing?.title ?? "");
  const [body, setBody] = useState(existing?.body ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(!!existing);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await saveReviewAction({ productId, rating, title, body });
      if (r.ok) {
        setErrors({});
        setSaved(true);
        toast.success(t.saved);
      } else {
        setErrors(r.fieldErrors ?? { form: r.error });
      }
    });
  };

  const remove = () =>
    start(async () => {
      const r = await deleteReviewAction({ productId });
      if (r.ok) {
        setSaved(false);
        setRating(0);
        setTitle("");
        setBody("");
        toast.success(t.deleted);
      }
    });

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-2xl border bg-card p-5" aria-label={saved ? t.edit : t.write}>
      <h3 className="font-sans text-base font-medium">{saved ? t.edit : t.write}</h3>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">{t.rating}</legend>
        <div className="flex gap-1" onPointerLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer" onPointerEnter={() => setHover(n)}>
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="peer sr-only" />
              <span className="sr-only">{t.star(n)}</span>
              <StarIcon
                aria-hidden
                className={cn(
                  "size-7 rounded-sm peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50",
                  (hover || rating) >= n ? "fill-caramel text-caramel" : "text-muted-foreground/40",
                )}
              />
            </label>
          ))}
        </div>
        {errors.rating && <p className="mt-1 text-sm text-destructive">{errors.rating}</p>}
      </fieldset>
      <div className="space-y-1.5">
        <Label htmlFor="review-title">{t.title}</Label>
        <Input id="review-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className="h-9" />
        {errors.title && <p className="text-sm text-destructive">{errors.title}</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="review-body">{t.body}</Label>
        <textarea
          id="review-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={2000}
          aria-invalid={!!errors.body || undefined}
          className="min-h-28 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
        />
        {errors.body ? <p className="text-sm text-destructive">{errors.body}</p> : <p className="text-xs text-muted-foreground">{t.bodyHint}</p>}
      </div>
      {errors.form && (
        <p role="alert" className="text-sm text-destructive">
          {errors.form}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending} className="rounded-full px-5">
          {saved ? t.update : t.submit}
        </Button>
        {saved && (
          <Button type="button" variant="ghost" disabled={pending} onClick={remove}>
            {t.delete}
          </Button>
        )}
      </div>
    </form>
  );
}
