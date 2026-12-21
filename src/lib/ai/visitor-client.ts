"use client";

/**
 * Browser side of visitor identification for AI credits. With a Fingerprint public key the
 * v4 agent is loaded from Fingerprint's CDN (as their docs prescribe; not bundled, not copied)
 * and every request gets a fresh event_id, which the server verifies via the Server API.
 * Without a key (development only — the server refuses this in production) a random per-browser
 * id stands in.
 */

type Agent = { get(): Promise<{ event_id: string }> };

const PUBLIC_KEY = process.env.NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY;
const REGION = process.env.NEXT_PUBLIC_FINGERPRINT_REGION;
const DEV_KEY = "maison-dev-visitor";

let agent: Promise<Agent> | null = null;

function loadAgent(key: string): Promise<Agent> {
  agent ??= (async () => {
    const url = `https://fpjscdn.net/v4/${encodeURIComponent(key)}`;
    const Fingerprint = (await import(/* webpackIgnore: true */ url)) as { start(o: { region?: string }): Agent };
    const fp = Fingerprint.start(REGION ? { region: REGION } : {});
    // Docs: give the agent at least a second between start() and the first get().
    await new Promise((r) => setTimeout(r, 1_000));
    return fp;
  })().catch((e) => {
    agent = null;
    throw e;
  });
  return agent;
}

export function preloadVisitor(): void {
  if (PUBLIC_KEY) void loadAgent(PUBLIC_KEY).catch(() => {});
}

/** A fresh event id for one request (single use on the server). */
export async function visitorEventId(): Promise<string> {
  if (PUBLIC_KEY) {
    const fp = await loadAgent(PUBLIC_KEY);
    return (await fp.get()).event_id;
  }
  let id = localStorage.getItem(DEV_KEY);
  if (!id) {
    id = `dev-${crypto.randomUUID()}`;
    localStorage.setItem(DEV_KEY, id);
  }
  return id;
}
