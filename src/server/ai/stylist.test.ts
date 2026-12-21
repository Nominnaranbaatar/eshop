import { describe, expect, it } from "vitest";
import type { ChatLine } from "@/lib/ai/stream";
import { AI } from "@/lib/config";
import { openAiModel, type ChatModel, type ModelEvent, type ModelRequest } from "./model";
import { runStylistTurn, stylistTools, type StylistProduct } from "./stylist";

const product = (slug: string, id: number): StylistProduct => ({
  id, slug, name: slug, category: "Гэр", description: "", tags: [], colors: [], sizes: [],
  minPrice: 10_000, maxPrice: 10_000, stock: 3, rating: 4.5, ratingCount: 2,
});
const catalog = [product("oak-chair", 1), product("linen-throw", 2)];

function sseResponse(events: object[]): Response {
  const body = events.map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
  const bytes = new TextEncoder().encode(body);
  return new Response(new ReadableStream({ start(c) { c.enqueue(bytes.slice(0, 50)); c.enqueue(bytes.slice(50)); c.close(); } }), { status: 200 });
}

async function collect(model: ChatModel, req: Partial<ModelRequest> = {}) {
  const out: ModelEvent[] = [];
  for await (const e of model.stream({ model: "m", instructions: "", input: [], maxOutputTokens: 10, ...req })) out.push(e);
  return out;
}

describe("openAiModel", () => {
  it("maps confirmed stream events and sends the documented request fields", async () => {
    let sent: Record<string, unknown> = {};
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body));
      return sseResponse([
        { type: "response.created", response: { id: "resp_1" } },
        { type: "response.output_text.delta", delta: "Сайн " },
        { type: "response.output_text.delta", delta: "байна уу" },
        { type: "response.output_item.done", item: { type: "message" } },
        { type: "response.output_item.done", item: { type: "function_call", call_id: "c1", name: "show_products", arguments: '{"slugs":["oak-chair"]}' } },
        { type: "response.completed", response: { id: "resp_1" } },
      ]);
    }) as unknown as typeof fetch;
    const events = await collect(openAiModel("sk-test", fetchImpl), { previousResponseId: "resp_0", reasoningEffort: "low" });
    expect(events).toEqual([
      { type: "text", delta: "Сайн " },
      { type: "text", delta: "байна уу" },
      { type: "call", callId: "c1", name: "show_products", arguments: '{"slugs":["oak-chair"]}' },
      { type: "end", responseId: "resp_1", status: "completed" },
    ]);
    expect(sent).toMatchObject({ stream: true, previous_response_id: "resp_0", reasoning: { effort: "low" }, max_output_tokens: 10 });
  });

  it("throws on HTTP errors, failed responses and truncated streams", async () => {
    const f = (r: Response) => (async () => r) as unknown as typeof fetch;
    await expect(collect(openAiModel("k", f(new Response("no", { status: 429 }))))).rejects.toMatchObject({ status: 429 });
    await expect(collect(openAiModel("k", f(sseResponse([{ type: "response.failed", response: { error: { code: "server_error" } } }]))))).rejects.toThrow(/server_error/);
    await expect(collect(openAiModel("k", f(sseResponse([{ type: "response.output_text.delta", delta: "x" }]))))).rejects.toThrow(/ended early/);
  });
});

/** Scripted model: each round returns the next list of events. */
function scripted(rounds: ModelEvent[][]) {
  const requests: ModelRequest[] = [];
  const model: ChatModel = {
    mock: true,
    async *stream(req) {
      requests.push(req);
      yield* rounds[Math.min(requests.length - 1, rounds.length - 1)];
    },
  };
  return { model, requests };
}

const deps = (model: ChatModel, lines: ChatLine[]) => ({
  model,
  catalog,
  orders: [],
  productCards: async (ids: number[]) => ids.map((id) => ({ slug: catalog[id - 1].slug, name: "n", categoryName: "c", priceMnt: 1, compareAtMnt: null, image: null, imageAlt: "", ratingAvg: 0, inStock: true })),
  emit: (l: ChatLine) => lines.push(l),
});

describe("runStylistTurn", () => {
  it("runs show_products, feeds the result back with previous_response_id, then answers", async () => {
    const { model, requests } = scripted([
      [{ type: "call", callId: "c1", name: "show_products", arguments: '{"slugs":["linen-throw","nope","linen-throw"]}' }, { type: "end", responseId: "r1", status: "completed" }],
      [{ type: "text", delta: "Энэ таалагдах болов уу." }, { type: "end", responseId: "r2", status: "completed" }],
    ]);
    const lines: ChatLine[] = [];
    const res = await runStylistTurn([{ role: "user", content: "хөнжил" }], deps(model, lines));
    expect(res.sentText).toBe(true);
    expect(lines.map((l) => l.type)).toEqual(["products", "text"]);
    expect((lines[0] as { products: { slug: string }[] }).products.map((p) => p.slug)).toEqual(["linen-throw"]);
    expect(requests[1].previousResponseId).toBe("r1");
    expect(requests[1].input).toEqual([{ type: "function_call_output", call_id: "c1", output: expect.stringContaining("linen-throw") }]);
  });

  it("stops after maxToolRounds; the last round has no tools", async () => {
    const call: ModelEvent[] = [{ type: "call", callId: "c", name: "show_products", arguments: '{"slugs":["oak-chair"]}' }, { type: "end", responseId: "r", status: "completed" }];
    const { model, requests } = scripted([call]);
    await runStylistTurn([{ role: "user", content: "сандал" }], deps(model, []));
    expect(requests).toHaveLength(AI.maxToolRounds + 1);
    expect(requests.at(-1)!.tools).toBeUndefined();
    expect(requests[0].tools?.map((t) => t.name)).toEqual(["show_products"]);
  });

  it("show_order is offered only for the user's own orders", () => {
    expect(stylistTools(catalog, []).map((t) => t.name)).toEqual(["show_products"]);
    const order = { id: 42, status: "paid", totalMnt: 1, refundedMnt: 0, itemCount: 1, createdAt: "2026-12-01T00:00:00Z", holdExpiresAt: null, paymentStatus: "paid", firstImage: null };
    const tools = stylistTools(catalog, [order]);
    expect(tools[1].parameters).toMatchObject({ properties: { order_number: { enum: ["ORD-42"] } }, additionalProperties: false });
  });
});
