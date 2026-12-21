/**
 * Wire formats for the stylist chat. Pure, client-safe.
 *  - SseParser: incremental Server-Sent Events parser (OpenAI Responses API stream).
 *  - ChatLine / LineSplitter: our NDJSON response from /api/chat, one JSON object per line.
 */

export type SseMessage = { event: string | null; data: string };

export class SseParser {
  private buf = "";
  private cr = false;

  /** Feed a decoded chunk; returns every message completed by it. */
  push(chunk: string): SseMessage[] {
    // A CRLF may be split across chunks: a trailing CR waits for the next chunk.
    let text = (this.cr ? "\r" : "") + chunk;
    this.cr = text.endsWith("\r");
    if (this.cr) text = text.slice(0, -1);
    this.buf += text.replace(/\r\n?/g, "\n");
    const out: SseMessage[] = [];
    let end: number;
    while ((end = this.buf.indexOf("\n\n")) !== -1) {
      const block = this.buf.slice(0, end);
      this.buf = this.buf.slice(end + 2);
      let event: string | null = null;
      const data: string[] = [];
      for (const line of block.split("\n")) {
        if (line.startsWith(":")) continue;
        const i = line.indexOf(":");
        const field = i === -1 ? line : line.slice(0, i);
        let value = i === -1 ? "" : line.slice(i + 1);
        if (value.startsWith(" ")) value = value.slice(1);
        if (field === "event") event = value;
        else if (field === "data") data.push(value);
      }
      if (data.length > 0) out.push({ event, data: data.join("\n") });
    }
    return out;
  }
}

export type ChatProduct = {
  slug: string;
  name: string;
  categoryName: string;
  priceMnt: number;
  compareAtMnt: number | null;
  image: string | null;
  imageAlt: string;
  ratingAvg: number;
  inStock: boolean;
};

export type ChatOrder = { id: number; status: string; totalMnt: number; itemCount: number; createdAt: string; image: string | null };

export type ChatErrorCode = "no_credits" | "visitor" | "bad_request" | "unavailable" | "failed";

export type ChatLine =
  | { type: "text"; delta: string }
  | { type: "products"; products: ChatProduct[] }
  | { type: "order"; order: ChatOrder }
  | { type: "done"; creditsLeft: number; mock: boolean }
  | { type: "error"; code: ChatErrorCode; creditsLeft?: number };

export type ChatMessage = { role: "user" | "assistant"; content: string };

/** Splits a text stream into complete lines (NDJSON). */
export class LineSplitter {
  private buf = "";
  push(chunk: string): string[] {
    this.buf += chunk;
    const parts = this.buf.split("\n");
    this.buf = parts.pop() ?? "";
    return parts.filter((l) => l.trim() !== "");
  }
  flush(): string[] {
    const rest = this.buf.trim();
    this.buf = "";
    return rest ? [rest] : [];
  }
}
