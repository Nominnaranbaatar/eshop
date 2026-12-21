"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { mn } from "@/lib/i18n/mn";

/** Shared fallback for error.tsx boundaries. Shows the digest (matches server logs), never the message. */
export function ErrorView({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
      <h1 className="text-4xl">{mn.error.title}</h1>
      <p className="text-muted-foreground">{mn.error.body}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button className="rounded-full px-6" onClick={() => retry()}>
          {mn.error.retry}
        </Button>
        <Button variant="outline" className="rounded-full px-6" nativeButton={false} render={<Link href="/" />}>
          {mn.error.home}
        </Button>
      </div>
      {digest && <p className="font-mono text-xs text-muted-foreground">{mn.error.code(digest)}</p>}
    </main>
  );
}
