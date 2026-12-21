"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { allowedMethods, orderTotals, type CheckoutInput } from "@/lib/checkout/order";
import type { ShippingMethod } from "@/lib/config";
import { formatMnt } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { PROVINCES, UB, UB_DISTRICTS } from "@/lib/mongolia";
import { createOrderAction } from "@/server/actions/checkout";

export type CheckoutLine = { variantId: number; name: string; options: string; qty: number; priceMnt: number };
type Defaults = { fullName: string; phone: string; province: string; district: string; khoroo: string; line: string; shippingMethod: string } | null;

const t = mn.checkout;
const selectClass =
  "h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm";

export function CheckoutForm({ lines, email, defaults }: { lines: CheckoutLine[]; email: string; defaults: Defaults }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const initialProvince = defaults && (PROVINCES as readonly string[]).includes(defaults.province) ? defaults.province : UB;
  const [form, setForm] = useState<CheckoutInput>({
    fullName: defaults?.fullName ?? "",
    phone: defaults?.phone ?? "",
    province: initialProvince as CheckoutInput["province"],
    district: defaults?.district ?? "",
    khoroo: defaults?.khoroo ?? "",
    line: defaults?.line ?? "",
    shippingMethod: allowedMethods(initialProvince).includes(defaults?.shippingMethod as ShippingMethod)
      ? (defaults!.shippingMethod as ShippingMethod)
      : allowedMethods(initialProvince)[0]!,
    ebarimtRecipient: "citizen",
    ebarimtConsumerNo: "",
    ebarimtCustomerRegNo: "",
  });

  const set = <K extends keyof CheckoutInput>(key: K, value: CheckoutInput[K]) => {
    setForm((f) => {
      const next = { ...f, [key]: value };
      if (key === "province") {
        const methods = allowedMethods(String(value));
        if (!methods.includes(next.shippingMethod)) next.shippingMethod = methods[0]!;
        if (f.province !== value) next.district = "";
      }
      return next;
    });
    setFieldErrors((e) => ({ ...e, [key]: "" }));
  };

  const subtotal = lines.reduce((s, l) => s + l.qty * l.priceMnt, 0);
  const totals = orderTotals(subtotal, form.shippingMethod);
  const isUb = form.province === UB;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await createOrderAction(form);
      if (res.ok) {
        router.push(`/checkout/pay/${res.orderId}`);
        return;
      }
      setError(res.error);
      setFieldErrors(res.fieldErrors ?? {});
    });
  }

  const field = (key: keyof CheckoutInput, label: string, input: React.ReactNode, hint?: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={key}>{label}</Label>
      {input}
      {fieldErrors[key] ? (
        <p className="text-sm text-destructive" id={`${key}-error`}>
          {fieldErrors[key]}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
  const inputProps = (key: keyof CheckoutInput) => ({
    id: key,
    name: key,
    value: String(form[key] ?? ""),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key, e.target.value as never),
    "aria-invalid": fieldErrors[key] ? true : undefined,
    "aria-describedby": fieldErrors[key] ? `${key}-error` : undefined,
    className: "h-10",
  });

  return (
    <form onSubmit={submit} noValidate className="grid gap-10 lg:grid-cols-[1fr_380px]">
      <div className="space-y-10">
        <section className="space-y-4">
          <h2 className="font-sans text-lg font-medium">{t.contact}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {field("fullName", t.fullName, <Input {...inputProps("fullName")} autoComplete="name" maxLength={80} />)}
            {field("phone", t.phone, <Input {...inputProps("phone")} type="tel" inputMode="tel" autoComplete="tel" placeholder="99112233" />, t.phoneHint)}
          </div>
          <p className="text-sm text-muted-foreground">
            {t.email}: {email}
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="font-sans text-lg font-medium">{t.address}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {field(
              "province",
              t.province,
              <select id="province" className={selectClass} value={form.province} onChange={(e) => set("province", e.target.value as CheckoutInput["province"])}>
                {PROVINCES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>,
            )}
            {field(
              "district",
              t.district,
              isUb ? (
                <select
                  id="district"
                  className={selectClass}
                  value={form.district}
                  aria-invalid={fieldErrors.district ? true : undefined}
                  onChange={(e) => set("district", e.target.value)}
                >
                  <option value="">—</option>
                  {UB_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              ) : (
                <Input {...inputProps("district")} maxLength={60} />
              ),
            )}
            {field("khoroo", t.khoroo, <Input {...inputProps("khoroo")} maxLength={40} />)}
            {field("line", t.line, <Input {...inputProps("line")} placeholder={t.linePlaceholder} autoComplete="street-address" maxLength={200} />)}
          </div>
        </section>

        <fieldset className="space-y-3">
          <legend className="mb-3 font-sans text-lg font-medium">{t.shipping}</legend>
          {allowedMethods(form.province).map((m) => {
            const fee = orderTotals(subtotal, m).shipping;
            return (
              <label key={m} className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border p-4 has-checked:border-foreground">
                <span className="flex items-center gap-3">
                  <input type="radio" name="shippingMethod" value={m} checked={form.shippingMethod === m} onChange={() => set("shippingMethod", m)} />
                  {t.methods[m]}
                </span>
                <span className="tabular-nums">{fee === 0 ? t.free : formatMnt(fee)}</span>
              </label>
            );
          })}
          {fieldErrors.shippingMethod && <p className="text-sm text-destructive">{fieldErrors.shippingMethod}</p>}
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-3 font-sans text-lg font-medium">{t.ebarimt}</legend>
          {(["citizen", "consumer", "organization"] as const).map((r) => (
            <label key={r} className="flex cursor-pointer items-center gap-3 rounded-2xl border p-4 has-checked:border-foreground">
              <input type="radio" name="ebarimtRecipient" value={r} checked={form.ebarimtRecipient === r} onChange={() => set("ebarimtRecipient", r)} />
              {t.ebarimtOptions[r]}
            </label>
          ))}
          {form.ebarimtRecipient === "consumer" &&
            field("ebarimtConsumerNo", t.consumerNo, <Input {...inputProps("ebarimtConsumerNo")} inputMode="numeric" maxLength={8} />)}
          {form.ebarimtRecipient === "organization" &&
            field("ebarimtCustomerRegNo", t.regNo, <Input {...inputProps("ebarimtCustomerRegNo")} inputMode="numeric" maxLength={7} />)}
        </fieldset>
      </div>

      <aside className="h-fit space-y-5 rounded-3xl border bg-card p-6 lg:sticky lg:top-28">
        <h2 className="font-sans text-lg font-medium">{t.summary}</h2>
        <ul className="space-y-3 text-sm">
          {lines.map((l) => (
            <li key={l.variantId} className="flex justify-between gap-4">
              <span className="min-w-0">
                {l.name} × {l.qty}
                {l.options && <span className="block text-muted-foreground">{l.options}</span>}
              </span>
              <span className="shrink-0 tabular-nums">{formatMnt(l.qty * l.priceMnt)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-2 border-t pt-4 text-sm">
          <div className="flex justify-between">
            <dt>{t.subtotal}</dt>
            <dd className="tabular-nums">{formatMnt(totals.subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>{t.shippingFee}</dt>
            <dd className="tabular-nums">{totals.shipping === 0 ? t.free : formatMnt(totals.shipping)}</dd>
          </div>
          <div className="flex items-baseline justify-between border-t pt-3 text-base">
            <dt className="font-medium">{t.total}</dt>
            <dd className="text-xl font-medium tabular-nums" data-testid="checkout-total">
              {formatMnt(totals.total)}
            </dd>
          </div>
          <p className="text-xs text-muted-foreground">{t.vatIncluded(formatMnt(totals.vat))}</p>
        </dl>
        {error && (
          <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={pending} className="h-12 w-full rounded-full text-base">
          {pending ? t.paying : t.pay}
        </Button>
        <p className="text-xs text-muted-foreground">{t.payNote}</p>
        <p className="text-xs text-muted-foreground">
          {mn.legal.checkoutNote}{" "}
          <Link href="/legal/terms" target="_blank" className="underline underline-offset-2 hover:text-foreground">
            {mn.legal.terms}
          </Link>
          {" · "}
          <Link href="/legal/privacy" target="_blank" className="underline underline-offset-2 hover:text-foreground">
            {mn.legal.privacy}
          </Link>
        </p>
      </aside>
    </form>
  );
}
