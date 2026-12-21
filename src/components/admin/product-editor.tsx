"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ProductInput } from "@/lib/admin/product-schema";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import type { ProductForm } from "@/server/admin/queries";
import { saveProductAction } from "@/server/actions/admin";

const t = mn.admin.product;
const UPLOAD_URL = "https://upload.imagekit.io/api/v1/files/upload";

type Variant = { id: number | null; sku: string; color: string; size: string; priceMnt: string; compareAtMnt: string; stock: string; lowStockThreshold: string };

const emptyVariant = (): Variant => ({ id: null, sku: "", color: "", size: "", priceMnt: "", compareAtMnt: "", stock: "0", lowStockThreshold: "5" });

const textareaClass =
  "min-h-24 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";
const selectClass = "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

const lines = (s: string) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

/** "Материал: Маалинга" → ["Материал", "Маалинга"] */
function parseSpecs(s: string): [string, string][] {
  return lines(s).map((l) => {
    const i = l.indexOf(":");
    return i < 0 ? [l, ""] : [l.slice(0, i).trim(), l.slice(i + 1).trim()];
  });
}

/** "Ivory #f3eee4" → { name, hex } */
function parseColors(s: string) {
  return lines(s).map((l) => {
    const m = /^(.*?)\s+(#[0-9a-fA-F]{6})$/.exec(l);
    return m ? { name: m[1]!.trim(), hex: m[2]! } : { name: l, hex: "" };
  });
}

export function ProductEditor({ categories, initial }: { categories: { id: number; name: string }[]; initial: ProductForm | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [f, setF] = useState({
    name: initial?.name ?? "",
    slug: initial?.slug ?? "",
    description: initial?.description ?? "",
    categoryId: String(initial?.categoryId ?? categories[0]?.id ?? ""),
    brand: initial?.brand ?? "",
    status: initial?.status ?? "draft",
    highlights: (initial?.highlights ?? []).join("\n"),
    tags: (initial?.tags ?? []).join(", "),
    specs: (initial?.specs ?? []).map(([k, v]) => `${k}: ${v}`).join("\n"),
    colors: (initial?.colors ?? []).map((c) => `${c.name} ${c.hex}`).join("\n"),
    seoTitle: initial?.seoTitle ?? "",
    seoDescription: initial?.seoDescription ?? "",
  });
  const [variants, setVariants] = useState<Variant[]>(
    initial?.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      color: v.color,
      size: v.size,
      priceMnt: String(v.priceMnt),
      compareAtMnt: v.compareAtMnt === null ? "" : String(v.compareAtMnt),
      stock: String(v.stock),
      lowStockThreshold: String(v.lowStockThreshold),
    })) ?? [emptyVariant()],
  );
  const [media, setMedia] = useState(initial?.media ?? []);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF((x) => ({ ...x, [k]: e.target.value }));
  const setVariant = (i: number, k: keyof Variant, v: string) => setVariants((vs) => vs.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const err = (k: string) => errors[k];
  const errPrefix = (p: string) => Object.entries(errors).find(([k]) => k === p || k.startsWith(`${p}.`))?.[1];

  function payload(): ProductInput {
    return {
      id: initial?.id ?? null,
      slug: f.slug,
      name: f.name,
      description: f.description,
      highlights: lines(f.highlights),
      categoryId: Number(f.categoryId),
      brand: f.brand,
      tags: f.tags
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
      specs: parseSpecs(f.specs),
      colors: parseColors(f.colors),
      status: f.status as ProductInput["status"],
      seoTitle: f.seoTitle,
      seoDescription: f.seoDescription,
      variants: variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        color: v.color,
        size: v.size,
        priceMnt: Number(v.priceMnt),
        compareAtMnt: v.compareAtMnt.trim() === "" ? null : Number(v.compareAtMnt),
        stock: Number(v.stock),
        lowStockThreshold: Number(v.lowStockThreshold),
      })),
      media,
    };
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    start(async () => {
      const r = await saveProductAction(payload());
      if (r.ok) {
        setErrors({});
        toast.success(mn.admin.saved);
        if (!initial && r.id) router.push(`/admin/products/${r.id}`);
      } else {
        setErrors(r.fieldErrors ?? {});
        setFormError(r.error);
      }
    });
  }

  async function upload(file: File) {
    setUploading(true);
    try {
      const auth = await fetch("/api/imagekit/auth", { cache: "no-store" });
      if (auth.status === 503) {
        toast.error(t.uploadUnavailable);
        return;
      }
      if (!auth.ok) throw new Error("auth");
      const a = (await auth.json()) as { token: string; expire: number; signature: string; publicKey: string };
      const body = new FormData();
      body.set("file", file);
      body.set("fileName", file.name);
      body.set("publicKey", a.publicKey);
      body.set("signature", a.signature);
      body.set("expire", String(a.expire));
      body.set("token", a.token);
      body.set("folder", "/maison/products");
      const res = await fetch(UPLOAD_URL, { method: "POST", body });
      if (!res.ok) throw new Error("upload");
      const { url } = (await res.json()) as { url: string };
      setMedia((m) => [...m, { url, alt: f.name }]);
    } catch {
      toast.error(t.uploadFailed);
    } finally {
      setUploading(false);
    }
  }

  const field = (id: string, label: string, control: React.ReactNode, hint?: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {control}
      {err(id) ? <p className="text-sm text-destructive">{err(id)}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link href="/admin/products" className="text-sm text-muted-foreground hover:underline">
            ← {t.back}
          </Link>
          <h1 className="mt-1 text-4xl">{initial ? initial.name : t.newTitle}</h1>
        </div>
        <div className="flex items-center gap-3">
          {initial && (
            <Link href={`/products/${initial.slug}`} className="text-sm hover:underline">
              {t.view} ↗
            </Link>
          )}
          <Button type="submit" disabled={pending} className="h-10 rounded-full px-6">
            {pending ? mn.admin.saving : mn.admin.save}
          </Button>
        </div>
      </div>
      {formError && (
        <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
          {formError}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className="space-y-4 rounded-2xl border bg-card p-5">
            <h2 className="font-sans text-base font-medium">{t.basics}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {field("name", t.name, <Input id="name" value={f.name} onChange={set("name")} aria-invalid={!!err("name") || undefined} className="h-9" />)}
              {field("slug", t.slug, <Input id="slug" value={f.slug} onChange={set("slug")} aria-invalid={!!err("slug") || undefined} className="h-9 font-mono" />, t.slugHint)}
            </div>
            {field("description", t.description, <textarea id="description" value={f.description} onChange={set("description")} className={cn(textareaClass, "min-h-32")} />)}
            {field("highlights", t.highlights, <textarea id="highlights" value={f.highlights} onChange={set("highlights")} className={textareaClass} />)}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="specs">{t.specs}</Label>
                <textarea id="specs" value={f.specs} onChange={set("specs")} aria-invalid={!!errPrefix("specs") || undefined} className={textareaClass} />
                {errPrefix("specs") && <p className="text-sm text-destructive">{errPrefix("specs")}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="colors">{t.colors}</Label>
                <textarea id="colors" value={f.colors} onChange={set("colors")} aria-invalid={!!errPrefix("colors") || undefined} className={textareaClass} placeholder="Ivory #f3eee4" />
                {errPrefix("colors") && <p className="text-sm text-destructive">{errPrefix("colors")}</p>}
              </div>
            </div>
          </section>

          <section className="space-y-4 rounded-2xl border bg-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-sans text-base font-medium">{t.variants}</h2>
              <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => setVariants((v) => [...v, emptyVariant()])}>
                + {t.addVariant}
              </Button>
            </div>
            {err("variants") && <p className="text-sm text-destructive">{err("variants")}</p>}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    {Object.values(t.variantCols).map((c) => (
                      <th key={c} className="px-1 py-1 font-normal">
                        {c}
                      </th>
                    ))}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {variants.map((v, i) => (
                    <tr key={v.id ?? `new-${i}`} className="align-top" data-testid="variant-row">
                      {(["sku", "color", "size", "priceMnt", "compareAtMnt", "stock", "lowStockThreshold"] as const).map((k) => (
                        <td key={k} className="px-1 py-1">
                          <Input
                            value={v[k]}
                            onChange={(e) => setVariant(i, k, e.target.value)}
                            inputMode={["sku", "color", "size"].includes(k) ? undefined : "numeric"}
                            aria-label={`${t.variantCols[k === "priceMnt" ? "price" : k === "compareAtMnt" ? "compareAt" : k === "lowStockThreshold" ? "low" : k]} ${i + 1}`}
                            aria-invalid={!!err(`variants.${i}.${k}`) || undefined}
                            className={cn("h-8", k === "sku" && "font-mono")}
                          />
                          {err(`variants.${i}.${k}`) && <p className="mt-1 max-w-40 text-xs text-destructive">{err(`variants.${i}.${k}`)}</p>}
                        </td>
                      ))}
                      <td className="px-1 py-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={variants.length === 1}
                          onClick={() => setVariants((vs) => vs.filter((_, j) => j !== i))}
                        >
                          {t.removeVariant}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <div className="space-y-6">
          <section className="space-y-4 rounded-2xl border bg-card p-5">
            {field(
              "status",
              t.status,
              <select id="status" value={f.status} onChange={set("status")} className={selectClass}>
                {Object.entries(mn.admin.productsPage.status).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>,
            )}
            {field(
              "categoryId",
              t.category,
              <select id="categoryId" value={f.categoryId} onChange={set("categoryId")} className={selectClass}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>,
            )}
            {field("brand", t.brand, <Input id="brand" value={f.brand} onChange={set("brand")} className="h-9" />)}
            {field("tags", t.tags, <Input id="tags" value={f.tags} onChange={set("tags")} className="h-9" />)}
          </section>

          <section className="space-y-3 rounded-2xl border bg-card p-5">
            <h2 className="font-sans text-base font-medium">{t.images}</h2>
            <ul className="space-y-3">
              {media.map((m, i) => (
                <li key={`${m.url}-${i}`} className="flex gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- preview of an arbitrary URL before it is saved */}
                  <img src={m.url} alt="" className="size-14 shrink-0 rounded-lg bg-muted object-cover" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <Input
                      value={m.url}
                      onChange={(e) => setMedia((ms) => ms.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))}
                      aria-label={`${t.imageUrl} ${i + 1}`}
                      aria-invalid={!!err(`media.${i}.url`) || undefined}
                      className="h-8 text-xs"
                    />
                    <Input
                      value={m.alt}
                      onChange={(e) => setMedia((ms) => ms.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)))}
                      placeholder={t.imageAlt}
                      aria-label={`${t.imageAlt} ${i + 1}`}
                      className="h-8 text-xs"
                    />
                    {err(`media.${i}.url`) && <p className="text-xs text-destructive">{err(`media.${i}.url`)}</p>}
                    <div className="flex gap-2 text-xs">
                      {i > 0 && (
                        <button type="button" className="hover:underline" onClick={() => setMedia((ms) => [...ms.slice(0, i - 1), ms[i]!, ms[i - 1]!, ...ms.slice(i + 1)])}>
                          ↑ {t.moveUp}
                        </button>
                      )}
                      <button type="button" className="text-destructive hover:underline" onClick={() => setMedia((ms) => ms.filter((_, j) => j !== i))}>
                        {t.remove}
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => setMedia((m) => [...m, { url: "", alt: f.name }])}>
                + {t.addImage}
              </Button>
              <label className={cn("inline-flex h-7 cursor-pointer items-center rounded-full border px-3 text-[0.8rem] font-medium hover:bg-muted", uploading && "opacity-50")}>
                {uploading ? t.uploading : t.upload}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  className="sr-only"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void upload(file);
                  }}
                />
              </label>
            </div>
          </section>

          <section className="space-y-4 rounded-2xl border bg-card p-5">
            <h2 className="font-sans text-base font-medium">{t.seo}</h2>
            {field("seoTitle", t.seoTitle, <Input id="seoTitle" value={f.seoTitle} onChange={set("seoTitle")} maxLength={70} className="h-9" />)}
            {field("seoDescription", t.seoDescription, <textarea id="seoDescription" value={f.seoDescription} onChange={set("seoDescription")} maxLength={160} className={textareaClass} />)}
          </section>
        </div>
      </div>
    </form>
  );
}
