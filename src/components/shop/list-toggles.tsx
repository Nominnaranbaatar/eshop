"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { HeartIcon, ScaleIcon } from "lucide-react";
import { toast } from "sonner";
import { signInUrl } from "@/lib/auth/safe-next";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import { toggleCompareAction, toggleWishlistAction } from "@/server/actions/lists";

type Props = {
  productId: number;
  slug: string;
  saved: boolean;
  compared: boolean;
  disabled?: boolean;
};

const btn =
  "inline-flex h-10 items-center gap-2 rounded-full border bg-card px-4 text-sm transition hover:bg-muted disabled:opacity-50";

export function ListToggles({ productId, slug, saved: initialSaved, compared: initialCompared, disabled }: Props) {
  const router = useRouter();
  const [saved, setSaved] = useState(initialSaved);
  const [compared, setCompared] = useState(initialCompared);
  const [pending, startTransition] = useTransition();

  function onWishlist() {
    startTransition(async () => {
      const res = await toggleWishlistAction({ productId });
      if (!res.ok) {
        if (res.signIn) router.push(signInUrl(`/products/${slug}`));
        else toast.error(res.error);
        return;
      }
      setSaved(res.saved);
      toast.success(res.saved ? mn.wishlist.added : mn.wishlist.removed, {
        action: res.saved ? { label: mn.wishlist.title, onClick: () => router.push("/wishlist") } : undefined,
      });
    });
  }

  function onCompare() {
    startTransition(async () => {
      const res = await toggleCompareAction({ productId });
      if (!res.ok) {
        toast.error(res.error, { action: { label: mn.compare.view, onClick: () => router.push("/compare") } });
        return;
      }
      setCompared(res.saved);
      if (res.saved) {
        toast.success(mn.compare.added, { action: { label: mn.compare.view, onClick: () => router.push("/compare") } });
      }
    });
  }

  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={onWishlist}
        disabled={disabled || pending}
        aria-pressed={saved}
        className={btn}
      >
        <HeartIcon className={cn("size-4", saved && "fill-caramel text-caramel")} />
        {saved ? mn.wishlist.remove : mn.wishlist.add}
      </button>
      <button type="button" onClick={onCompare} disabled={disabled || pending} aria-pressed={compared} className={btn}>
        <ScaleIcon className={cn("size-4", compared && "text-caramel")} />
        {compared ? mn.compare.remove : mn.compare.add}
      </button>
      {compared && (
        <Link href="/compare" className="inline-flex h-10 items-center px-2 text-sm underline underline-offset-4">
          {mn.compare.view}
        </Link>
      )}
    </div>
  );
}
