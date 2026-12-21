import { z } from "zod";
import { getApiUser } from "@/lib/auth/session";
import { AI } from "@/lib/config";
import type { ChatLine } from "@/lib/ai/stream";
import { AiNotConfigured, DEV_VISITOR_RE, fingerprintConfig, openAiKey } from "@/server/ai/config";
import { verifyVisitor } from "@/server/ai/fingerprint";
import { mockModel, openAiModel } from "@/server/ai/model";
import { getStylistCatalog, productCardsForChat, runStylistTurn } from "@/server/ai/stylist";
import { creditsLeft, refundCredit, reserveCredit } from "@/server/ai/usage";
import { listAccountOrders } from "@/server/orders/view";

/**
 * Stylist chat. Each POST costs one of AI.dailyFreeMessages credits per Fingerprint visitor and
 * UB calendar day (atomic reservation; refunded when the model fails before answering).
 * Response: NDJSON ChatLine stream. Errors before streaming are JSON with a status code.
 */
export const maxDuration = 60;

const FEATURE = "chat";

const bodySchema = z.object({
  eventId: z.string().min(6).max(128),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(AI.maxMessageChars) }))
    .min(1)
    .max(AI.maxMessages)
    .refine((m) => m[m.length - 1].role === "user", "last message must be from the user"),
});

type Visitor = { ok: true; visitorId: string } | { ok: false; status: number; code: "visitor" | "unavailable" };

async function resolveVisitor(eventId: string): Promise<Visitor> {
  let cfg;
  try {
    cfg = fingerprintConfig();
  } catch (e) {
    if (e instanceof AiNotConfigured) return { ok: false, status: 503, code: "unavailable" };
    throw e;
  }
  if (!cfg) {
    // Development without Fingerprint keys: a per-browser id (never in production, see config).
    return DEV_VISITOR_RE.test(eventId) ? { ok: true, visitorId: eventId } : { ok: false, status: 403, code: "visitor" };
  }
  const v = await verifyVisitor(eventId, cfg);
  if (!v.ok) {
    console.warn(`[chat] visitor rejected: ${v.reason}`);
    return { ok: false, status: 403, code: "visitor" };
  }
  return { ok: true, visitorId: v.visitorId };
}

const json = (body: ChatLine | Record<string, unknown>, status: number) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function GET(request: Request) {
  const eventId = new URL(request.url).searchParams.get("eventId") ?? "";
  const visitor = await resolveVisitor(eventId);
  if (!visitor.ok) return json({ type: "error", code: visitor.code }, visitor.status);
  return json({ creditsLeft: await creditsLeft(visitor.visitorId, FEATURE, AI.dailyFreeMessages), limit: AI.dailyFreeMessages }, 200);
}

export async function POST(request: Request) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ type: "error", code: "bad_request" }, 400);
  const { eventId, messages } = parsed.data;

  let apiKey: string | null;
  try {
    apiKey = openAiKey();
  } catch {
    return json({ type: "error", code: "unavailable" }, 503);
  }

  const visitor = await resolveVisitor(eventId);
  if (!visitor.ok) return json({ type: "error", code: visitor.code }, visitor.status);
  const { visitorId } = visitor;

  const reservation = await reserveCredit(visitorId, FEATURE, AI.dailyFreeMessages);
  if (!reservation) return json({ type: "error", code: "no_credits", creditsLeft: 0 }, 402);
  const left = AI.dailyFreeMessages - reservation.used;

  const user = await getApiUser();
  const [catalog, orders] = await Promise.all([getStylistCatalog(), user ? listAccountOrders(user.id, 20) : Promise.resolve([])]);
  const model = apiKey
    ? openAiModel(apiKey)
    : mockModel(catalog.map((p) => ({ slug: p.slug, text: `${p.name} ${p.category} ${p.tags.join(" ")} ${p.colors.join(" ")}`, rating: p.rating })));

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (line: ChatLine) => controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      let sentText = false;
      try {
        ({ sentText } = await runStylistTurn(messages, {
          model,
          catalog,
          orders,
          productCards: productCardsForChat,
          emit: (line) => {
            if (line.type === "text") sentText = true;
            emit(line);
          },
          signal: request.signal,
        }));
        emit({ type: "done", creditsLeft: left, mock: model.mock });
      } catch (e) {
        // Status/code only: no prompt or response content in logs.
        console.error(`[chat] model failed: ${e instanceof Error ? e.message : "unknown"}`);
        let credits = left;
        if (!sentText) {
          await refundCredit(visitorId, FEATURE, reservation).catch(() => {});
          credits = left + 1;
        }
        if (!request.signal.aborted) emit({ type: "error", code: "failed", creditsLeft: credits });
      } finally {
        try {
          controller.close();
        } catch {
          /* client went away */
        }
      }
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}
