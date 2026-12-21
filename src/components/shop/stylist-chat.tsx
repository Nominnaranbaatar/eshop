"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PackageIcon, SendIcon, SparklesIcon, SquareIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AI } from "@/lib/config";
import { LineSplitter, type ChatErrorCode, type ChatLine, type ChatOrder, type ChatProduct } from "@/lib/ai/stream";
import { preloadVisitor, visitorEventId } from "@/lib/ai/visitor-client";
import { formatDate, formatMnt, formatOrderNumber } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";

const t = mn.stylist;

type Entry =
  | { kind: "user"; text: string }
  | { kind: "assistant"; text: string }
  | { kind: "products"; products: ChatProduct[] }
  | { kind: "order"; order: ChatOrder }
  | { kind: "error"; code: ChatErrorCode | "network" };

export function StylistChat() {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [credits, setCredits] = useState<number | null>(null);
  const [mock, setMock] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const loadedCredits = useRef(false);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    preloadVisitor();
    if (loadedCredits.current) return;
    loadedCredits.current = true;
    (async () => {
      try {
        const res = await fetch(`/api/chat?eventId=${encodeURIComponent(await visitorEventId())}`, { cache: "no-store" });
        if (res.ok) setCredits(((await res.json()) as { creditsLeft: number }).creditsLeft);
      } catch {
        /* counter stays unknown */
      }
    })();
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [entries]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function send(text: string) {
    const content = text.trim().slice(0, AI.maxMessageChars);
    if (!content || busy) return;
    const history = entries
      .filter((e): e is Extract<Entry, { kind: "user" | "assistant" }> => (e.kind === "user" || e.kind === "assistant") && e.text.trim() !== "")
      .map((e) => ({ role: e.kind, content: e.text.slice(0, AI.maxMessageChars) }));
    const messages = [...history, { role: "user" as const, content }].slice(-AI.maxMessages);
    setEntries((prev) => [...prev, { kind: "user", text: content }]);
    setDraft("");
    setBusy(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const push = (e: Entry) => setEntries((prev) => [...prev, e]);
    const appendText = (delta: string) =>
      setEntries((prev) => {
        const last = prev[prev.length - 1];
        if (last?.kind === "assistant") return [...prev.slice(0, -1), { kind: "assistant", text: last.text + delta }];
        return [...prev, { kind: "assistant", text: delta }];
      });

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ eventId: await visitorEventId(), messages }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => null)) as Extract<ChatLine, { type: "error" }> | null;
        if (err?.creditsLeft !== undefined) setCredits(err.creditsLeft);
        push({ kind: "error", code: err?.code ?? "failed" });
        return;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      const lines = new LineSplitter();
      const handle = (raw: string) => {
        let line: ChatLine;
        try {
          line = JSON.parse(raw) as ChatLine;
        } catch {
          return;
        }
        if (line.type === "text") appendText(line.delta);
        else if (line.type === "products") push({ kind: "products", products: line.products });
        else if (line.type === "order") push({ kind: "order", order: line.order });
        else if (line.type === "done") {
          setCredits(line.creditsLeft);
          setMock(line.mock);
        } else if (line.type === "error") {
          if (line.creditsLeft !== undefined) setCredits(line.creditsLeft);
          push({ kind: "error", code: line.code });
        }
      };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        lines.push(value).forEach(handle);
      }
      lines.flush().forEach(handle);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) push({ kind: "error", code: "network" });
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  const outOfCredits = credits === 0;

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed right-4 bottom-4 z-40 inline-flex h-12 items-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-lg transition hover:bg-primary/90 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:right-6 sm:bottom-6"
        >
          <SparklesIcon className="size-4" aria-hidden="true" />
          {t.open}
        </button>
      )}
      {open && (
        <section
          role="dialog"
          aria-label={t.title}
          className="fixed inset-x-0 bottom-0 z-50 flex h-[85dvh] flex-col border bg-background shadow-2xl sm:inset-x-auto sm:right-6 sm:bottom-6 sm:h-[min(640px,80dvh)] sm:w-[400px] sm:rounded-2xl"
        >
          <header className="flex items-start gap-3 border-b px-4 py-3">
            <span className="mt-0.5 inline-flex size-8 items-center justify-center rounded-full bg-muted">
              <SparklesIcon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-heading text-base">{t.title}</h2>
              <p className="text-xs text-muted-foreground" data-testid="stylist-credits">
                {credits === null ? t.creditsUnknown : t.credits(credits, AI.dailyFreeMessages)}
              </p>
            </div>
            <Button variant="ghost" size="icon-sm" onClick={() => setOpen(false)} aria-label={t.close}>
              <XIcon />
            </Button>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            {entries.length === 0 && (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">{t.subtitle}</p>
                <div className="flex flex-wrap gap-2">
                  {t.suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={busy || outOfCredits}
                      onClick={() => send(s)}
                      className="rounded-full border px-3 py-1.5 text-left text-xs hover:bg-muted disabled:opacity-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {entries.map((e, i) => (
              <EntryView key={i} entry={e} onNavigate={() => setOpen(false)} />
            ))}
            {busy && entries[entries.length - 1]?.kind === "user" && <p className="text-xs text-muted-foreground">{t.thinking}</p>}
            {mock && <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">{t.mock}</p>}
          </div>

          <form
            className="border-t p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send(draft);
            }}
          >
            <div className="flex items-end gap-2">
              <label className="flex-1">
                <span className="sr-only">{t.placeholder}</span>
                <textarea
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void send(draft);
                    }
                  }}
                  rows={2}
                  maxLength={AI.maxMessageChars}
                  disabled={outOfCredits}
                  placeholder={outOfCredits ? t.errors.no_credits : t.placeholder}
                  className="block max-h-32 min-h-10 w-full resize-none rounded-xl border border-input bg-card px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-60"
                />
              </label>
              {busy ? (
                <Button type="button" variant="outline" size="icon-lg" onClick={() => abortRef.current?.abort()} aria-label={t.stop}>
                  <SquareIcon />
                </Button>
              ) : (
                <Button type="submit" size="icon-lg" disabled={!draft.trim() || outOfCredits} aria-label={t.send}>
                  <SendIcon />
                </Button>
              )}
            </div>
            <p className="mt-2 text-[11px] leading-snug text-muted-foreground">{t.privacy}</p>
          </form>
        </section>
      )}
    </>
  );
}

function EntryView({ entry, onNavigate }: { entry: Entry; onNavigate: () => void }) {
  switch (entry.kind) {
    case "user":
      return <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground">{entry.text}</p>;
    case "assistant":
      return <p className="w-fit max-w-[90%] rounded-2xl rounded-bl-sm bg-muted px-3 py-2 text-sm whitespace-pre-wrap">{entry.text}</p>;
    case "error":
      return (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {t.errors[entry.code]}
        </p>
      );
    case "products":
      return (
        <ul className="grid grid-cols-2 gap-2" data-testid="stylist-products">
          {entry.products.map((p) => (
            <li key={p.slug}>
              <Link href={`/products/${p.slug}`} onClick={onNavigate} className="group block rounded-xl border p-2 hover:bg-muted/50">
                <div className="relative aspect-4/5 overflow-hidden rounded-lg bg-muted">
                  {p.image && <Image src={p.image} alt={p.imageAlt} fill sizes="180px" className="object-cover" />}
                </div>
                <p className="mt-2 line-clamp-2 text-xs font-medium">{p.name}</p>
                <p className={cn("text-xs tabular-nums", p.inStock ? "text-muted-foreground" : "text-destructive")}>
                  {p.inStock ? formatMnt(p.priceMnt) : t.outOfStock}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      );
    case "order": {
      const o = entry.order;
      return (
        <Link href={`/account/orders/${o.id}`} onClick={onNavigate} className="flex items-center gap-3 rounded-xl border p-3 hover:bg-muted/50">
          <span className="inline-flex size-10 items-center justify-center rounded-lg bg-muted">
            <PackageIcon className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 text-sm">
            <span className="block font-medium">{t.orderCard(formatOrderNumber(o.id))}</span>
            <span className="block text-xs text-muted-foreground">
              {mn.account.status[o.status as keyof typeof mn.account.status] ?? o.status} · {formatMnt(o.totalMnt)} · {formatDate(o.createdAt)}
            </span>
          </span>
        </Link>
      );
    }
  }
}
