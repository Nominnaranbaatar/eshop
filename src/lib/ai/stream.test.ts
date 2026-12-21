import { describe, expect, it } from "vitest";
import { LineSplitter, SseParser } from "./stream";

describe("SseParser", () => {
  it("parses events split across arbitrary chunks", () => {
    const p = new SseParser();
    const text =
      'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"Сай"}\n\n' +
      ': keep-alive\n\n' +
      'event: response.completed\r\ndata: {"type":"response.completed"}\r\n\r\n';
    const got = [];
    for (let i = 0; i < text.length; i += 7) got.push(...p.push(text.slice(i, i + 7)));
    expect(got).toEqual([
      { event: "response.output_text.delta", data: '{"type":"response.output_text.delta","delta":"Сай"}' },
      { event: "response.completed", data: '{"type":"response.completed"}' },
    ]);
  });
  it("joins multi-line data and keeps an incomplete tail buffered", () => {
    const p = new SseParser();
    expect(p.push("data: a\ndata: b\n\ndata: c")).toEqual([{ event: null, data: "a\nb" }]);
    expect(p.push("\n\n")).toEqual([{ event: null, data: "c" }]);
  });
});

describe("LineSplitter", () => {
  it("returns only complete lines until flush", () => {
    const s = new LineSplitter();
    expect(s.push('{"a":1}\n{"b"')).toEqual(['{"a":1}']);
    expect(s.push(":2}\n\n")).toEqual(['{"b":2}']);
    expect(s.push('{"c":3}')).toEqual([]);
    expect(s.flush()).toEqual(['{"c":3}']);
  });
});
