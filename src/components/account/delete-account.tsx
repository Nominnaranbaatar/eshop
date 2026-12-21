"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth/client";
import { mn } from "@/lib/i18n/mn";
import { deleteAccountAction } from "@/server/actions/account";

const t = mn.account.danger;

export function DeleteAccount({ email }: { email: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    start(async () => {
      const r = await deleteAccountAction({ confirmEmail: typed });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      await authClient.signOut().catch(() => undefined); // drop any client-side session state
      toast.success(t.done);
      router.replace("/");
      router.refresh();
    });
  };

  return (
    <section className="space-y-3 rounded-2xl border border-destructive/30 p-5">
      <h2 className="font-sans text-base font-medium text-destructive">{t.title}</h2>
      <p className="max-w-2xl text-sm text-muted-foreground">{t.body}</p>
      <Button variant="destructive" className="rounded-full" onClick={() => ref.current?.showModal()}>
        {t.open}
      </Button>
      <dialog ref={ref} className="m-auto w-[min(92vw,30rem)] rounded-3xl border bg-card p-0 text-foreground backdrop:bg-black/40" aria-labelledby="delete-title">
        <form onSubmit={submit} className="space-y-4 p-6">
          <h2 id="delete-title" className="text-2xl">
            {t.title}
          </h2>
          <p className="text-sm text-muted-foreground">{t.body}</p>
          <div className="space-y-1.5">
            <Label htmlFor="confirm-email">{t.confirmLabel(email)}</Label>
            <Input id="confirm-email" type="email" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} className="h-10" />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => ref.current?.close()}>
              {mn.admin.cancel}
            </Button>
            <Button type="submit" variant="destructive" disabled={pending || typed.trim().toLowerCase() !== email.toLowerCase()} className="rounded-full">
              {t.confirm}
            </Button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
