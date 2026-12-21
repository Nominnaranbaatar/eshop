import type { Block } from "@/lib/legal/content";

/** Renders legal/help text blocks: strings are paragraphs, `{ list }` is a bullet list. */
export function LegalBlocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="space-y-3 text-[15px] leading-relaxed text-foreground/85">
      {blocks.map((b, i) =>
        typeof b === "string" ? (
          <p key={i}>{b}</p>
        ) : (
          <ul key={i} className="list-disc space-y-1.5 pl-5 marker:text-muted-foreground">
            {b.list.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}
