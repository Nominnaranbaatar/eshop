import "server-only";
import { SseParser } from "@/lib/ai/stream";

/**
 * OpenAI Responses API over plain fetch (no SDK). Only stream events confirmed in the API
 * reference are used: response.created, response.output_text.delta, response.output_item.done
 * (function_call items), response.completed, response.incomplete, response.failed, error.
 */

export type FunctionTool = {
  type: "function";
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  strict: true;
};

export type ModelInput =
  | { role: "user" | "assistant"; content: string }
  | { type: "function_call_output"; call_id: string; output: string };

export type ModelRequest = {
  model: string;
  instructions: string;
  input: ModelInput[];
  tools?: FunctionTool[];
  previousResponseId?: string;
  maxOutputTokens: number;
  reasoningEffort?: "low" | "medium" | "high";
};

export type ModelEvent =
  | { type: "text"; delta: string }
  | { type: "call"; callId: string; name: string; arguments: string }
  | { type: "end"; responseId: string; status: "completed" | "incomplete" };

export class ModelError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export interface ChatModel {
  readonly mock: boolean;
  stream(req: ModelRequest, signal?: AbortSignal): AsyncGenerator<ModelEvent>;
}

type StreamPayload = {
  type?: string;
  delta?: string;
  item?: { type?: string; call_id?: string; name?: string; arguments?: string };
  response?: { id?: string; error?: { code?: string } | null };
  code?: string;
};

export function openAiModel(apiKey: string, fetchImpl: typeof fetch = fetch): ChatModel {
  return {
    mock: false,
    async *stream(req, signal) {
      const res = await fetchImpl("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          model: req.model,
          instructions: req.instructions,
          input: req.input,
          tools: req.tools,
          previous_response_id: req.previousResponseId,
          max_output_tokens: req.maxOutputTokens,
          reasoning: req.reasoningEffort ? { effort: req.reasoningEffort } : undefined,
          stream: true,
        }),
        signal,
      });
      // Never include the body: it could echo request content. Status is enough for logs.
      if (!res.ok || !res.body) throw new ModelError(`openai http ${res.status}`, res.status);

      const parser = new SseParser();
      const decoder = new TextDecoder();
      const reader = res.body.getReader();
      let responseId = "";
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          for (const msg of parser.push(decoder.decode(value, { stream: true }))) {
            if (msg.data === "[DONE]") continue;
            let ev: StreamPayload;
            try {
              ev = JSON.parse(msg.data) as StreamPayload;
            } catch {
              continue;
            }
            switch (ev.type) {
              case "response.created":
                responseId = ev.response?.id ?? responseId;
                break;
              case "response.output_text.delta":
                if (ev.delta) yield { type: "text", delta: ev.delta };
                break;
              case "response.output_item.done":
                if (ev.item?.type === "function_call" && ev.item.call_id && ev.item.name) {
                  yield { type: "call", callId: ev.item.call_id, name: ev.item.name, arguments: ev.item.arguments ?? "{}" };
                }
                break;
              case "response.completed":
              case "response.incomplete":
                yield {
                  type: "end",
                  responseId: ev.response?.id ?? responseId,
                  status: ev.type === "response.completed" ? "completed" : "incomplete",
                };
                return;
              case "response.failed":
                throw new ModelError(`openai failed: ${ev.response?.error?.code ?? "unknown"}`);
              case "error":
                throw new ModelError(`openai error: ${ev.code ?? "unknown"}`);
            }
          }
        }
      } finally {
        reader.releaseLock();
      }
      throw new ModelError("openai stream ended early");
    },
  };
}

/**
 * Development stand-in when OPENAI_API_KEY is empty: answers are clearly marked as a demo,
 * product picks are simple keyword matches. Refused in production by openAiKey().
 */
export type MockCatalogItem = { slug: string; text: string; rating: number };

export function mockModel(catalog: MockCatalogItem[]): ChatModel {
  const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3);
  return {
    mock: true,
    async *stream(req) {
      const answered = req.input.some((i) => "type" in i && i.type === "function_call_output");
      const chunks = (s: string) => Array.from({ length: Math.ceil([...s].length / 12) }, (_, i) => [...s].slice(i * 12, i * 12 + 12).join(""));
      const id = `mock_${crypto.randomUUID()}`;
      if (answered) {
        for (const c of chunks(" Сонирхсон бараагаа дарж дэлгэрэнгүйг нь үзээрэй.")) yield { type: "text", delta: c };
        yield { type: "end", responseId: id, status: "completed" };
        return;
      }
      const last = [...req.input].reverse().find((i): i is { role: "user"; content: string } => "role" in i && i.role === "user");
      const q = new Set(words(last?.content ?? ""));
      const scored = catalog
        .map((p) => ({ p, s: words(p.text).filter((w) => [...q].some((x) => w.startsWith(x) || x.startsWith(w))).length }))
        .sort((a, b) => b.s - a.s || b.p.rating - a.p.rating);
      const picks = scored.slice(0, 3).map((x) => x.p.slug);
      const text = "[Туршилтын горим — OpenAI түлхүүр тохируулаагүй] Таны хүсэлтэд тохирох хэдэн бараа санал болгоё.";
      await new Promise((r) => setTimeout(r, 300));
      for (const c of chunks(text)) yield { type: "text", delta: c };
      const canShow = req.tools?.some((t) => t.name === "show_products");
      if (canShow && picks.length > 0) {
        yield { type: "call", callId: `call_${crypto.randomUUID()}`, name: "show_products", arguments: JSON.stringify({ slugs: picks }) };
      }
      yield { type: "end", responseId: id, status: "completed" };
    },
  };
}
