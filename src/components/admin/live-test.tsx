"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mn } from "@/lib/i18n/mn";
import { createLiveTestOrderAction } from "@/server/actions/admin";

const t = mn.admin.liveTest;

export function LiveTestCard() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [pending, start] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await createLiveTestOrderAction({ phone });
      if (r.ok && r.orderId) router.push(`/checkout/pay/${r.orderId}`);
      else if (!r.ok) toast.error(r.error);
    });
  };

  return (
    <section className="rounded-2xl border border-dashed bg-card p-5" aria-labelledby="live-test">
      <h2 id="live-test" className="font-sans text-base font-medium">
        {t.title}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t.body}</p>
      <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="live-test-phone">{t.phone}</Label>
          <Input id="live-test-phone" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-44" />
        </div>
        <Button type="submit" disabled={pending} className="rounded-full px-5">
          {pending ? t.creating : t.submit}
        </Button>
      </form>
    </section>
  );
}
